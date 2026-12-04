extends RefCounted
## Hero ability + passive implementations built from a small set of gameplay
## primitives (damage, heal, shield, dash, skillshot, area, buff, crowd control).
## Numbers come from data/heroes.json; behaviour lives here.
## 1:1 port of web/src/core/abilities.js. `game` is a LoeGame (untyped to avoid
## a preload cycle), `h` is a Hero.
##
## Aim dictionaries: {x, z} point, {dx, dz} direction, {unit} target (any subset).

const Util = preload("res://scripts/core/util.gd")
const ProjectileScript = preload("res://scripts/core/projectile.gd")

# AI usage hints per ability: how the bot should use it.
const AI_HINTS := {
	"kaelen_1": {"use": "engage", "minRange": 2.0}, "kaelen_2": {"use": "pbaoe"}, "kaelen_u": {"use": "engage_aoe"},
	"lyra_1": {"use": "poke", "farm": true}, "lyra_2": {"use": "aoe", "farm": true}, "lyra_u": {"use": "aoe"},
	"thorne_1": {"use": "engage", "minRange": 1.5}, "thorne_2": {"use": "pbaoe"}, "thorne_u": {"use": "pbaoe_cc"},
	"vex_1": {"use": "target"}, "vex_2": {"use": "escape"}, "vex_u": {"use": "execute"},
	"seren_1": {"use": "poke", "farm": true}, "seren_2": {"use": "selfbuff"}, "seren_u": {"use": "poke_long"},
	"mira_1": {"use": "heal_aoe"}, "mira_2": {"use": "poke"}, "mira_u": {"use": "team_heal"},
	"grak_1": {"use": "cone", "farm": true}, "grak_2": {"use": "selfbuff"}, "grak_u": {"use": "selfbuff_ult"},
	"nyx_1": {"use": "poke", "farm": true}, "nyx_2": {"use": "aoe"}, "nyx_u": {"use": "aoe"},
	"bram_1": {"use": "poke"}, "bram_2": {"use": "pbaoe", "farm": true}, "bram_u": {"use": "engage"},
	"ryn_1": {"use": "cone", "farm": true}, "ryn_2": {"use": "escape_dash"}, "ryn_u": {"use": "aoe"},
}


# ---------------------------------------------------------------- helpers
static func skill_damage(h, idx: int) -> float:
	var a: Dictionary = h.ability_def(idx)
	var lv: int = maxi(1, int(h.skill_lv[idx]))
	var d := Util.level_value(a["dmg"], lv)
	var r: Dictionary = a.get("ratio", {})
	if r.has("atk"):
		d += float(h.stats["atk"]) * float(r["atk"])
	if r.has("mp"):
		d += float(h.stats["mp"]) * float(r["mp"])
	if r.has("hp"):
		d += float(h.stats["hp"]) * float(r["hp"])
	return d


static func enemies_in_circle(game, h, x: float, z: float, r: float) -> Array:
	var out: Array = []
	for u in game.enemies_of(h, x, z, r):
		if u.kind == "tower" or u.kind == "nexus":
			continue
		if u.kind == "hero" and u.respawn_timer > 0:
			continue
		if u.is_untargetable():
			continue
		out.append(u)
	return out


static func hit_skill(game, h, t, dmg: float, dtype: String) -> void:
	game.damage(h, t, dmg, dtype, {"skill": true})
	if h.hero_id == "nyx" and t.alive:
		t.add_buff({"id": "nyx_shred", "dur": 3.0, "stats": {"mdef": -12.0}})


static func stun(t, dur: float, extra: Dictionary = {}):
	var b := {"id": "stun", "stun": true, "dur": dur}
	b.merge(extra, true)
	return t.add_buff(b)


static func slow(t, amt: float, dur: float):
	return t.add_buff({"id": "slow", "slow": amt, "dur": dur})


static func root(t, dur: float):
	return t.add_buff({"id": "root", "root": true, "dur": dur})


static func knockup(t, dur: float):
	return t.add_buff({"id": "knockup", "stun": true, "airborne": true, "dur": dur})


## Resolve where the player/AI is aiming. Returns {dir:{x,z}, x, z, dist}.
## May set aim["unit"] when auto-targeting (like the JS version).
static func resolve_aim(game, h, a: Dictionary, aim: Dictionary) -> Dictionary:
	var rng: float = a["range"]
	var px := 0.0
	var pz := 0.0
	var has_p := false
	if aim.has("x"):
		px = aim["x"]
		pz = aim["z"]
		has_p = true
	var au = aim.get("unit", null)
	if au != null and au.alive:
		px = au.x
		pz = au.z
		has_p = true
	if not has_p and aim.has("dx"):
		px = h.x + float(aim["dx"]) * rng
		pz = h.z + float(aim["dz"]) * rng
		has_p = true
	if not has_p:
		var t = auto_target(game, h, rng + 2.0)
		if t != null:
			px = t.x
			pz = t.z
			if aim.get("unit", null) == null:
				aim["unit"] = t
		else:
			px = h.x + sin(h.face) * rng
			pz = h.z + cos(h.face) * rng
	var dx: float = px - h.x
	var dz: float = pz - h.z
	var d := sqrt(dx * dx + dz * dz)
	if d < 0.01:
		dx = sin(h.face)
		dz = cos(h.face)
		d = 1.0
	var n := {"x": dx / d, "z": dz / d}
	var cd := minf(d, rng)
	return {"dir": n, "x": h.x + n["x"] * cd, "z": h.z + n["z"] * cd, "dist": cd}


static func auto_target(game, h, rng: float):
	var best = null
	var bs := 1e9
	for u in game.units:
		if not game.can_target(h, u) or u.kind == "tower" or u.kind == "nexus":
			continue
		var d := Util.dist(h.x, h.z, u.x, u.z)
		if d > rng + u.radius:
			continue
		var s: float = d + (-6.0 if u.kind == "hero" else 0.0) + (u.hp_pct() * 2.0)
		if s < bs:
			bs = s
			best = u
	return best


static func skillshot(game, h, dir: Dictionary, o: Dictionary):
	var cfg := {"x": h.x + float(dir["x"]) * 0.6, "z": h.z + float(dir["z"]) * 0.6, "y": 1.2,
		"dx": dir["x"], "dz": dir["z"], "team": h.team, "src": h}
	cfg.merge(o, true)
	var p = ProjectileScript.new().setup(cfg)
	game.projectiles.append(p)
	return p


static func dash_to(game, h, dir: Dictionary, distance: float, speed: float, o: Dictionary = {}) -> void:
	var d := {"dx": dir["x"], "dz": dir["z"], "remaining": distance, "speed": speed, "hit": {}}
	d.merge(o, true)
	h.dash = d
	h.path = null
	h.goal = null
	if not (o.has("trail") and o["trail"] == false):
		game.vfx("trail", {"unit": h, "color": o.get("color", h.def["colors"]["accent"]), "dur": distance / speed + 0.2})


## Collide during a dash with enemies within radius
static func dash_collider(game, h, radius: float, fn: Callable) -> Callable:
	return func(u) -> void:
		for e in enemies_in_circle(game, h, u.x, u.z, radius):
			if u.dash != null and u.dash["hit"].has(e.id):
				continue
			if u.dash != null:
				u.dash["hit"][e.id] = true
			fn.call(e)


static func vex_isolation(game, h, t) -> float:
	for u in game.units:
		if u != t and u.alive and u.team == t.team and (u.kind == "hero" or u.kind == "minion" or u.kind == "tower") \
				and Util.dist(u.x, u.z, t.x, t.z) < 5.0:
			return 1.0
	return 1.2


# ---------------------------------------------------------------- abilities
## Returns false when the cast is invalid (no mana/cd consumed).
static func cast_ability(game, h, idx: int, aim: Dictionary) -> bool:
	var a: Dictionary = h.ability_def(idx)
	var r := _impl(game, h, a, aim)
	if r == false:
		return false
	# face the aim direction
	var au = aim.get("unit", null)
	if aim.has("x") or au != null:
		var tx: float = au.x if au != null else float(aim["x"])
		var tz: float = au.z if au != null else float(aim["z"])
		if h.dash == null:
			h.face = Util.angle_of(tx - h.x, tz - h.z)
	return true


static func _impl(game, h, a: Dictionary, aim: Dictionary) -> bool:
	match String(a["id"]):
		# ---------------- Kaelen
		"kaelen_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var on_hit := func(e) -> void:
				hit_skill(game, h, e, dmg, "phys")
				slow(e, 0.35, 1.5)
				game.vfx("hit", {"x": e.x, "z": e.z, "color": "#ffd36a"})
			dash_to(game, h, A["dir"], float(a["range"]), 30.0, {"onStep": dash_collider(game, h, 1.6, on_hit)})
		"kaelen_2":
			var dmg := skill_damage(h, 1)
			for e in enemies_in_circle(game, h, h.x, h.z, float(a["range"])):
				hit_skill(game, h, e, dmg, "phys")
			h.add_shield(Util.level_value(a["shield"], int(h.skill_lv[1])) + float(h.stats["atk"]) * 0.5, 3.0)
			game.vfx("slash", {"x": h.x, "z": h.z, "radius": a["range"], "color": "#ffcf5a", "arc": TAU, "face": h.face})
			game.vfx("shield", {"unit": h, "color": "#ffe9a0", "dur": 3.0})
		"kaelen_u":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 2)
			var dist_a: float = A["dist"]
			var radius: float = a["radius"]
			game.vfx("telegraph", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#ffb02e", "dur": 0.45})
			var on_step := func(u) -> void:
				if u.dash == null or dist_a <= 0.0:
					return
				var p: float = 1.0 - float(u.dash["remaining"]) / dist_a
				u.y = sin(p * PI) * 4.0
			var on_end := func(u) -> void:
				u.y = 0.0
				if game.nav.is_blocked(u.x, u.z):
					var p: Array = game.nav.nearest_open(game.nav.to_cell(u.x), game.nav.to_cell(u.z))
					u.x = game.nav.to_world(p[0])
					u.z = game.nav.to_world(p[1])
				for e in enemies_in_circle(game, h, u.x, u.z, radius):
					hit_skill(game, h, e, dmg, "phys")
					stun(e, 1.0)
				game.vfx("explosion", {"x": u.x, "z": u.z, "radius": radius, "color": "#ffb02e"})
				game.emit_event("shake", {"power": 0.6})
			# JS divides by A.dist (speed = dist/0.45); guard against a zero-length leap
			var spd: float = maxf(dist_a, 0.01) / 0.45
			dash_to(game, h, A["dir"], dist_a, spd, {"ignoreWalls": true, "trail": true, "color": "#ffb02e",
				"onStep": on_step, "onEnd": on_end})

		# ---------------- Lyra
		"lyra_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var boom := func(x: float, z: float) -> void:
				for e in enemies_in_circle(game, h, x, z, 2.2):
					hit_skill(game, h, e, dmg, "magic")
				game.vfx("explosion", {"x": x, "z": z, "radius": 2.2, "color": "#8fb3ff"})
			var on_hit := func(u, _p) -> void:
				boom.call(u.x, u.z)
			var on_expire := func(p) -> void:
				boom.call(p.x, p.z)
			skillshot(game, h, A["dir"], {"speed": a["speed"], "range": a["range"], "width": a["width"], "visual": "star",
				"color": "#a8c6ff", "size": 0.7, "onHit": on_hit, "onExpire": on_expire})
		"lyra_2":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 1)
			var radius: float = a["radius"]
			game.vfx("telegraph", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#9fe8ff", "dur": 0.5})
			game.schedule(0.5, func() -> void:
				for e in enemies_in_circle(game, h, A["x"], A["z"], radius):
					hit_skill(game, h, e, dmg, "magic")
					slow(e, 0.45, 2.0)
				game.vfx("frost", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#bff4ff"})
			)
		"lyra_u":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 2)
			var radius: float = a["radius"]
			game.vfx("telegraph", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#ff8a3a", "dur": 1.6})
			for i in 3:
				game.vfx("meteor", {"x": A["x"] + (randf() - 0.5) * 2.0, "z": A["z"] + (randf() - 0.5) * 2.0, "radius": radius,
					"color": "#ff7a2a", "delay": 0.15 + i * 0.5, "fall": 0.35})
				game.schedule(0.5 + i * 0.5, func() -> void:
					for e in enemies_in_circle(game, h, A["x"], A["z"], radius):
						hit_skill(game, h, e, dmg, "magic")
					game.emit_event("shake", {"power": 0.35})
				)

		# ---------------- Thorne
		"thorne_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var on_step := func(u) -> void:
				var first_hero = null
				var first_any = null
				for e in enemies_in_circle(game, h, u.x, u.z, 1.7):
					if e.kind == "hero" or e.kind == "monster" or e.kind == "minion":
						if first_any == null:
							first_any = e
						if e.kind == "hero" and first_hero == null:
							first_hero = e
				var e = first_hero if first_hero != null else first_any
				if e != null:
					hit_skill(game, h, e, dmg, "phys")
					stun(e, 1.0)
					game.vfx("explosion", {"x": e.x, "z": e.z, "radius": 1.8, "color": "#9ad8ff"})
					game.end_dash(u)
			dash_to(game, h, A["dir"], float(a["range"]), 24.0, {"onStep": on_step})
		"thorne_2":
			h.add_buff({"id": "bulwark", "dur": 3.0, "stats": {"dr": 0.4}})
			for e in enemies_in_circle(game, h, h.x, h.z, float(a["range"])):
				if e.kind != "tower":
					e.add_buff({"id": "taunt", "taunt": true, "src": h, "dur": 1.2})
			game.vfx("ring", {"x": h.x, "z": h.z, "radius": a["range"], "color": "#5fd0ff", "dur": 0.5})
			game.vfx("shield", {"unit": h, "color": "#5fd0ff", "dur": 3.0})
		"thorne_u":
			var dmg := skill_damage(h, 2)
			var radius: float = a["radius"]
			game.vfx("telegraph", {"x": h.x, "z": h.z, "radius": radius, "color": "#c7a46a", "dur": 0.4})
			h.cast_lock = 0.45
			game.schedule(0.4, func() -> void:
				if not h.alive:
					return
				for e in enemies_in_circle(game, h, h.x, h.z, radius):
					hit_skill(game, h, e, dmg, "magic")
					knockup(e, 1.25)
				game.vfx("quake", {"x": h.x, "z": h.z, "radius": radius, "color": "#c7a46a"})
				game.emit_event("shake", {"power": 0.8})
			)

		# ---------------- Vex
		"vex_1":
			var au = aim.get("unit", null)
			var t = au if (au != null and game.can_target(h, au)) else auto_target(game, h, float(a["range"]) + 1.0)
			if t == null or Util.dist(h.x, h.z, t.x, t.z) > float(a["range"]) + t.radius + 1.0:
				return false
			var dmg := skill_damage(h, 0)
			game.vfx("blink", {"x": h.x, "z": h.z, "color": "#c04dff"})
			var n := Util.norm(h.x - t.x, h.z - t.z)
			h.x = t.x + n["x"] * (t.radius + 0.9)
			h.z = t.z + n["z"] * (t.radius + 0.9)
			h.px = h.x
			h.pz = h.z
			h.face = Util.angle_of(t.x - h.x, t.z - h.z)
			h.target = t
			hit_skill(game, h, t, dmg * vex_isolation(game, h, t), "phys")
			game.vfx("slash", {"x": t.x, "z": t.z, "radius": 2.0, "color": "#d27bff", "arc": 2.0, "face": h.face})
			if not t.alive and t.kind == "hero":
				game.schedule(0.01, func() -> void:
					h.cds[0] = 0.5
				)
		"vex_2":
			h.add_buff({"id": "smoke", "stealth": true, "dur": 2.5, "stats": {"msBonus": 0.4}})
			game.vfx("smoke", {"x": h.x, "z": h.z, "radius": 3.0, "color": "#6a4a8a"})
			for u in game.units:
				if u.target == h:
					u.target = null
		"vex_u":
			var au = aim.get("unit", null)
			var t = au if (au != null and game.can_target(h, au)) else auto_target(game, h, float(a["range"]) + 1.0)
			if t == null or Util.dist(h.x, h.z, t.x, t.z) > float(a["range"]) + t.radius + 1.5:
				return false
			var dmg := skill_damage(h, 2)
			game.vfx("mark", {"unit": t, "color": "#c04dff", "dur": 1.2})
			h.target = t
			game.schedule(1.2, func() -> void:
				if not t.alive:
					return
				var missing: float = float(t.stats["hp"]) - t.hp
				hit_skill(game, h, t, (dmg + missing * 0.3) * vex_isolation(game, h, t), "phys")
				game.vfx("explosion", {"x": t.x, "z": t.z, "radius": 2.5, "color": "#c04dff"})
			)

		# ---------------- Seren
		"seren_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var base_ang := Util.angle_of(A["dir"]["x"], A["dir"]["z"])
			var on_hit := func(u, _p) -> void:
				hit_skill(game, h, u, dmg, "phys")
			for i in range(-2, 3):
				var ang := base_ang + i * 0.13
				skillshot(game, h, {"x": sin(ang), "z": cos(ang)}, {"speed": a["speed"], "range": a["range"], "width": a["width"],
					"visual": "arrow", "color": "#c8ffd8", "onHit": on_hit})
		"seren_2":
			h.add_buff({"id": "hawk", "dur": 4.0, "stats": {"asBonus": 0.6, "range": 1.5}})
			game.vfx("aura", {"unit": h, "color": "#b8ffcf", "dur": 4.0})
		"seren_u":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 2)
			var on_hit := func(u, p) -> void:
				hit_skill(game, h, u, dmg, "phys")
				stun(u, clampf(1.0 + p.traveled / 25.0, 1.0, 2.5))
				game.vfx("explosion", {"x": u.x, "z": u.z, "radius": 2.5, "color": "#9effc2"})
				game.emit_event("shake", {"power": 0.4})
			skillshot(game, h, A["dir"], {"speed": a["speed"], "range": a["range"], "width": a["width"], "visual": "bigArrow",
				"color": "#9effc2", "heroesOnly": true, "size": 1.6, "onHit": on_hit})

		# ---------------- Mira
		"mira_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var heal_amt: float = Util.level_value(a["heal"], int(h.skill_lv[0])) + float(h.stats["mp"]) * 0.6
			var radius: float = a["radius"]
			game.vfx("bloom", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#ff9fd0"})
			for e in enemies_in_circle(game, h, A["x"], A["z"], radius):
				hit_skill(game, h, e, dmg, "magic")
			for al in game.allies_of(h, A["x"], A["z"], radius, true):
				game.heal(h, al, heal_amt)
		"mira_2":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 1)
			var on_hit := func(u, _p) -> void:
				hit_skill(game, h, u, dmg, "magic")
				root(u, 1.5)
				game.vfx("roots", {"unit": u, "color": "#5fbf4a", "dur": 1.5})
			skillshot(game, h, A["dir"], {"speed": a["speed"], "range": a["range"], "width": a["width"], "visual": "vine",
				"color": "#7bd36a", "onHit": on_hit})
		"mira_u":
			var heal_amt: float = Util.level_value(a["heal"], int(h.skill_lv[2])) + float(h.stats["mp"]) * 1.0
			var sh: float = Util.level_value(a["shield"], int(h.skill_lv[2])) + float(h.stats["mp"]) * 0.5
			for al in game.allies_of(h, h.x, h.z, float(a["range"]), true):
				game.heal(h, al, heal_amt)
				al.add_shield(sh, 3.0)
				al.cleanse()
				game.vfx("shield", {"unit": al, "color": "#fff0a8", "dur": 3.0})
			game.vfx("sanctuary", {"x": h.x, "z": h.z, "radius": a["range"], "color": "#fff0a8"})

		# ---------------- Grak
		"grak_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var face := Util.angle_of(A["dir"]["x"], A["dir"]["z"])
			h.face = face
			var heroes_hit := 0
			for e in enemies_in_circle(game, h, h.x, h.z, float(a["range"])):
				var ang := Util.angle_of(e.x - h.x, e.z - h.z)
				if absf(Util.ang_diff(ang, face)) > 1.1:
					continue
				hit_skill(game, h, e, dmg, "phys")
				if e.kind == "hero":
					heroes_hit += 1
			if heroes_hit > 0:
				game.heal(h, h, heroes_hit * (60.0 + float(h.stats["hp"]) * 0.03))
			game.vfx("slash", {"x": h.x, "z": h.z, "radius": a["range"], "color": "#ff4a3a", "arc": 2.2, "face": face})
		"grak_2":
			h.add_buff({"id": "warcry", "dur": 4.0, "stats": {"asBonus": 0.35, "msBonus": 0.25}})
			for e in enemies_in_circle(game, h, h.x, h.z, float(a["range"])):
				slow(e, 0.3, 2.0)
			game.vfx("ring", {"x": h.x, "z": h.z, "radius": a["range"], "color": "#ff6a3a", "dur": 0.6})
			game.vfx("aura", {"unit": h, "color": "#ff6a3a", "dur": 4.0})
		"grak_u":
			h.cleanse()
			h.add_buff({"id": "rampage", "dur": 6.0, "ccImmune": true, "enlarge": 1.3, "stats": {"atkMult": 0.4, "lifesteal": 0.25}})
			game.vfx("aura", {"unit": h, "color": "#ff2a1a", "dur": 6.0})
			game.vfx("ring", {"x": h.x, "z": h.z, "radius": 5.0, "color": "#ff2a1a", "dur": 0.6})

		# ---------------- Nyx
		"nyx_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var on_hit := func(u, _p) -> void:
				hit_skill(game, h, u, dmg, "magic")
			skillshot(game, h, A["dir"], {"speed": a["speed"], "range": a["range"], "width": a["width"], "pierce": true,
				"visual": "void", "color": "#b06bff", "size": 1.1, "onHit": on_hit})
		"nyx_2":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 1)
			var radius: float = a["radius"]
			game.vfx("telegraph", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#7b4dff", "dur": 0.6})
			game.vfx("vortex", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#9b6bff", "dur": 0.9})
			game.schedule(0.6, func() -> void:
				var ax: float = A["x"]
				var az: float = A["z"]
				for e in enemies_in_circle(game, h, ax, az, radius):
					hit_skill(game, h, e, dmg, "magic")
					if not e.is_cc_immune() and e.kind != "monster":
						var n := Util.norm(ax - e.x, az - e.z)
						var d: float = Util.dist(e.x, e.z, ax, az) * 0.8
						var nx: float = e.x + n["x"] * d
						var nz: float = e.z + n["z"] * d
						if not game.nav.is_blocked(nx, nz):
							e.x = nx
							e.z = nz
						stun(e, 0.4)
			)
		"nyx_u":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 2)
			var radius: float = a["radius"]
			game.vfx("zone", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#5a1d9a", "dur": 3.0})
			for i in 6:
				game.schedule(0.5 * i + 0.1, func() -> void:
					for e in enemies_in_circle(game, h, A["x"], A["z"], radius):
						hit_skill(game, h, e, dmg, "magic")
						slow(e, 0.5, 0.6)
				)

		# ---------------- Bram
		"bram_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var on_hit := func(u, _p) -> void:
				hit_skill(game, h, u, dmg, "magic")
				stun(u, 0.8)
				game.vfx("lightning", {"x": u.x, "z": u.z, "tx": u.x, "tz": u.z, "color": "#7fd8ff"})
			skillshot(game, h, A["dir"], {"speed": a["speed"], "range": a["range"], "width": a["width"], "visual": "hammer",
				"color": "#7fd8ff", "size": 1.0, "onHit": on_hit})
		"bram_2":
			var dmg := skill_damage(h, 1)
			for e in enemies_in_circle(game, h, h.x, h.z, float(a["range"])):
				hit_skill(game, h, e, dmg, "magic")
				slow(e, 0.5, 1.5)
			game.vfx("quake", {"x": h.x, "z": h.z, "radius": a["range"], "color": "#b5652e"})
			game.emit_event("shake", {"power": 0.3})
		"bram_u":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 2)
			var on_hit := func(e) -> void:
				hit_skill(game, h, e, dmg, "magic")
				knockup(e, 1.0)
				game.vfx("lightning", {"x": e.x, "z": e.z, "tx": e.x, "tz": e.z, "color": "#7fd8ff"})
			dash_to(game, h, A["dir"], float(a["range"]), 26.0, {"color": "#7fd8ff", "onStep": dash_collider(game, h, 2.2, on_hit)})

		# ---------------- Ryn
		"ryn_1":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 0)
			var base_ang := Util.angle_of(A["dir"]["x"], A["dir"]["z"])
			var on_hit := func(u, _p) -> void:
				hit_skill(game, h, u, dmg / (1.0 if u.kind == "hero" else 1.5), "phys")
			for i in range(-1, 2):
				var ang := base_ang + i * 0.22
				skillshot(game, h, {"x": sin(ang), "z": cos(ang)}, {"speed": a["speed"], "range": a["range"], "width": a["width"],
					"pierce": true, "visual": "pellet", "color": "#ffb13a", "onHit": on_hit})
			game.vfx("muzzle", {"unit": h, "color": "#ffb13a"})
		"ryn_2":
			var A := resolve_aim(game, h, a, aim)
			dash_to(game, h, A["dir"], float(a["range"]), 22.0, {"color": "#ffb13a"})
			h.add_buff({"id": "ryn_roll", "dur": 3.0, "rynEmpower": true})
		"ryn_u":
			var A := resolve_aim(game, h, a, aim)
			var dmg := skill_damage(h, 2)
			var radius: float = a["radius"]
			game.vfx("telegraph", {"x": A["x"], "z": A["z"], "radius": radius, "color": "#ff6a1a", "dur": 2.2})
			for i in 8:
				var rx: float = A["x"] + (randf() - 0.5) * radius * 1.2
				var rz: float = A["z"] + (randf() - 0.5) * radius * 1.2
				game.vfx("meteor", {"x": rx, "z": rz, "radius": 2.2, "color": "#ff8a2a", "delay": i * 0.25, "fall": 0.3, "small": true})
				game.schedule(i * 0.25 + 0.3, func() -> void:
					for e in enemies_in_circle(game, h, A["x"], A["z"], radius):
						hit_skill(game, h, e, dmg, "phys")
				)
		_:
			return false
	return true


# ---------------------------------------------------------------- passives
## Returns {dmg, dtype, after: Callable (may be invalid)}.
static func on_basic_attack_hit(game, h, t, dmg: float) -> Dictionary:
	var P: Dictionary = h.passive
	var dtype := "magic" if h.dtype == "magic" else "phys"
	var after := Callable()
	# jungle ember buff: bonus true damage burn
	var has_ember := false
	for b in h.buffs:
		if b.get("jungle", "") == "ember":
			has_ember = true
			break
	if has_ember:
		var burn: float = 20.0 + h.level * 6.0
		var burn_tick := func(u) -> void:
			game.damage(h, u, burn / 4.0, "true")
		after = func() -> void:
			if t.alive:
				t.add_buff({"id": "burn", "dur": 2.0, "tickEvery": 0.5, "tick": burn_tick})
	match String(h.hero_id):
		"kaelen":
			P["counter"] = int(P["counter"]) + 1
			if int(P["counter"]) % 3 == 0:
				dmg *= 1.6
				var prev := after
				var final_dmg := dmg
				after = func() -> void:
					if prev.is_valid():
						prev.call()
					game.heal(h, h, final_dmg * 0.4)
					game.vfx("slash", {"x": t.x, "z": t.z, "radius": 2.2, "color": "#ffd36a", "arc": 2.0, "face": h.face})
		"lyra":
			if P.get("ready", false):
				P["ready"] = false
				var extra: float = 80.0 + float(h.stats["mp"]) * 0.4
				var prev := after
				after = func() -> void:
					if prev.is_valid():
						prev.call()
					game.damage(h, t, extra, "magic", {"skill": true})
					game.vfx("explosion", {"x": t.x, "z": t.z, "radius": 1.2, "color": "#a8f0ff"})
			dmg += float(h.stats["mp"]) * 0.25
		"vex":
			dmg *= vex_isolation(game, h, t)
		"seren":
			P["stacks"] = mini(5, int(P["stacks"]) + 1)
			h.add_buff({"id": "seren_ms", "dur": 2.0, "stats": {"msBonus": 0.04 * int(P["stacks"])}})
		"grak":
			var ls: float = 0.25 * (1.0 - h.hp / float(h.stats["hp"]))
			var prev := after
			var final_dmg := dmg
			after = func() -> void:
				if prev.is_valid():
					prev.call()
				game.heal(h, h, final_dmg * ls, true)
		"ryn":
			P["counter"] = int(P["counter"]) + 1
			var roll = null
			for b in h.buffs:
				if b.get("rynEmpower", false):
					roll = b
					break
			if roll != null:
				dmg *= 1.5
				h.remove_buff("ryn_roll")
			if int(P["counter"]) % 4 == 0:
				var prev := after
				var final_dmg := dmg
				after = func() -> void:
					if prev.is_valid():
						prev.call()
					for e in game.enemies_of(h, t.x, t.z, 2.5):
						if e != t and e.kind != "tower" and e.kind != "nexus":
							game.damage(h, e, final_dmg * 0.7, "phys")
					game.vfx("explosion", {"x": t.x, "z": t.z, "radius": 2.5, "color": "#ff8a2a"})
		"mira", "nyx":
			dmg += float(h.stats["mp"]) * 0.25
	return {"dmg": dmg, "dtype": dtype, "after": after}


static func passive_tick(game, h, dt: float) -> void:
	if h.hero_id == "mira":
		h.passive["acc"] = float(h.passive.get("acc", 0.0)) + dt
		if float(h.passive["acc"]) >= 1.0:
			h.passive["acc"] = 0.0
			for al in game.allies_of(h, h.x, h.z, 8.0, true):
				game.heal(h, al, float(al.stats["hp"]) * 0.006, true)
	elif h.hero_id == "bram":
		if game.time - h.last_damaged_at > 5.0 and h.hp < float(h.stats["hp"]):
			game.heal(h, h, float(h.stats["hp"]) * 0.02 * dt, true)
	elif h.hero_id == "seren":
		if h.find_buff("seren_ms") == null:
			h.passive["stacks"] = 0
