extends RefCounted
## AI: hero bots (teammates + enemies), minions, towers and jungle monsters.
## 1:1 port of web/src/core/ai.js. An instance of this script is a HeroAI;
## minion/tower/monster AI are static functions.

const Util = preload("res://scripts/core/util.gd")
const MapLayout = preload("res://scripts/core/map_layout.gd")
const Abilities = preload("res://scripts/core/abilities.gd")

const STEP := 1.0 / 30.0

const DIFF := {
	"easy": {"react": 0.55, "aim": 1.6, "skillChance": 0.45, "aggression": 0.8, "dodge": 0.0},
	"normal": {"react": 0.35, "aim": 0.8, "skillChance": 0.75, "aggression": 1.0, "dodge": 0.3},
	"hard": {"react": 0.2, "aim": 0.25, "skillChance": 0.95, "aggression": 1.15, "dodge": 0.6},
}


# --------------------------------------------------------------- minions
static func minion_think(game, u, _dt: float = STEP) -> void:
	if u.is_stunned():
		return
	# re-evaluate target periodically
	u.think_t -= STEP
	if u.think_t > 0.0 and u.target != null and game.can_target(u, u.target) and Util.dist(u.x, u.z, u.target.x, u.target.z) < 10.0:
		return
	u.think_t = 0.4
	var best = null
	var bs := 1e9
	for o in game.units:
		if not o.alive or o.team == u.team or o.team == 2:
			continue
		if not game.can_target(u, o):
			continue
		var d := Util.dist(u.x, u.z, o.x, o.z)
		if d > 9.0:
			continue
		var s := d
		if o.kind == "hero":
			s += 4.0  # prefer minions
		if o.kind == "tower" or o.kind == "nexus":
			s += 2.0
		# protect allied heroes being attacked by enemy heroes
		if o.kind == "hero" and o.target != null and o.target.kind == "hero" and o.target.team == u.team:
			s -= 6.0
		if s < bs:
			bs = s
			best = o
	u.target = best
	if best == null:
		# advance along lane
		var p: Array = u.lane_path
		while u.wp < p.size() - 1 and Util.dist(u.x, u.z, p[u.wp]["x"], p[u.wp]["z"]) < 3.0:
			u.wp += 1
		var wpt: Dictionary = p[mini(u.wp, p.size() - 1)]
		if game.nav.line_clear(u.x, u.z, wpt["x"], wpt["z"]):
			u.move_dir = Util.norm(wpt["x"] - u.x, wpt["z"] - u.z)
			u.path = null
			u.goal = null
		else:
			u.move_dir = null
			game.move_to(u, wpt["x"], wpt["z"])
	else:
		u.move_dir = null


# --------------------------------------------------------------- towers
static func _tower_in_range(game, u, o, rng: float) -> bool:
	return game.can_target(u, o) and Util.dist(u.x, u.z, o.x, o.z) <= rng + o.radius


static func tower_think(game, u, _dt: float = STEP) -> void:
	# keep current target while valid & in range; switch to hero that attacks an ally hero
	var rng: float = float(u.stats["range"]) + 1.0
	for h in game.heroes:
		if h.team != u.team and h.alive and _tower_in_range(game, u, h, rng) and h.target != null and h.target.kind == "hero" \
				and h.target.team == u.team and game.time - h.last_attack_on_hero < 1.5:
			u.target = h
			return
	if u.target != null and _tower_in_range(game, u, u.target, rng):
		return
	var best = null
	var bs := 1e9
	for o in game.units:
		if o.team == u.team or o.team == 2 or not _tower_in_range(game, u, o, rng):
			continue
		var s: float = Util.dist(u.x, u.z, o.x, o.z) + (20.0 if o.kind == "hero" else 0.0)
		if s < bs:
			bs = s
			best = o
	u.target = best


# --------------------------------------------------------------- monsters
static func monster_think(game, u, _dt: float = STEP) -> void:
	var leash := 16.0 if (u.monster_type == "wyrm" or u.monster_type == "golem") else 12.0
	var home := Util.dist(u.x, u.z, u.home_x, u.home_z)
	if u.aggro != null and (not u.aggro.alive or home > leash or Util.dist(u.aggro.x, u.aggro.z, u.home_x, u.home_z) > leash + 4.0 or u.aggro.is_untargetable()):
		# switch to another nearby attacker or reset
		var other = null
		for h in game.heroes:
			if h.alive and h.team != 2 and Util.dist(h.x, h.z, u.home_x, u.home_z) < leash and game.time - float(u.damagers.get(h.id, -99.0)) < 4.0:
				other = h
				break
		u.aggro = other
		if other == null:
			u.resetting = true
			u.target = null
	if u.resetting:
		game.move_to(u, u.home_x, u.home_z)
		u.hp = minf(float(u.stats["hp"]), u.hp + float(u.stats["hp"]) * 0.2 * STEP * 3.0)
		if home < 1.0:
			u.resetting = false
			u.hp = u.stats["hp"]
			game.stop(u)
		return
	u.target = u.aggro
	if u.target != null and u.target.team == 2:
		u.target = null
	if u.target == null and home > 1.0:
		game.move_to(u, u.home_x, u.home_z)
	# epic monsters: area slam
	if u.target != null and (u.monster_type == "wyrm" or u.monster_type == "golem"):
		u.slam_t -= STEP
		if u.slam_t <= 0.0:
			u.slam_t = 7.0
			var r := 7.0 if u.monster_type == "wyrm" else 5.0
			game.vfx("telegraph", {"x": u.x, "z": u.z, "radius": r, "color": "#ff4040", "dur": 1.0})
			game.schedule(1.0, func() -> void:
				if not u.alive:
					return
				for e in game.enemies_of(u, u.x, u.z, r):
					if e.kind == "hero" or e.kind == "minion":
						game.damage(u, e, float(u.stats["atk"]) * 1.5, "magic")
				game.vfx("quake", {"x": u.x, "z": u.z, "radius": r, "color": "#ff7a4a" if u.monster_type == "wyrm" else "#c0a080"})
			)


# --------------------------------------------------------------- heroes
static func assign_lanes(heroes: Array) -> void:
	# assign by preferred lane, resolving duplicates
	var want := {"top": null, "mid": null, "bot": null, "jungle": null, "roam": null}
	var order := ["jungle", "mid", "bot", "top", "roam"]
	var rest: Array = []
	for h in heroes:
		var p: String = h.def["lane"]
		if want.get(p, null) == null:
			want[p] = h
			h.lane = p
		else:
			rest.append(h)
	for h in rest:
		var free := "mid"
		for k in order:
			if want[k] == null:
				free = k
				break
		want[free] = h
		h.lane = free


var game = null
var h = null
var t: float = 0.0
var diff: Dictionary = {}
var mode: String = "lane"
var focus = null
var build_idx: int = 0
var build: Array = []
var last_attacked: float = -99.0
var last_attacker = null
var camp_idx: int = 0
var push_lane: String = ""
var push_lane_t: float = 0.0


func _init(p_game, p_hero) -> void:
	game = p_game
	h = p_hero
	t = randf() * 0.3
	diff = DIFF.get(game.difficulty, DIFF["normal"])
	var b: Array = game.items_data["builds"][h.role]
	build = b.duplicate()


func lane_name() -> String:
	if h.lane == "roam":
		return "bot"
	if h.lane == "jungle":
		return "mid"
	return h.lane


func on_damaged(src) -> void:
	last_attacked = game.time
	last_attacker = src


func auto_level() -> void:
	var guard := 0
	while h.skill_points > 0 and guard < 10:
		guard += 1
		if h.can_level_skill(2):
			h.level_skill(2)
			continue
		# prefer main damage skill first
		var order := [0, 1]
		if int(h.skill_lv[1]) < int(h.skill_lv[0]) - 1 or (int(h.skill_lv[1]) == 0 and int(h.skill_lv[0]) >= 1):
			order.reverse()
		var done := false
		for i in order:
			if h.can_level_skill(i):
				h.level_skill(i)
				done = true
				break
		if not done:
			break


func shop() -> void:
	while build_idx < build.size():
		var id: String = build[build_idx]
		if h.items.has(id):
			build_idx += 1
			continue
		if h.gold >= float(game.items_by_id[id]["cost"]):
			game.buy_item(h, id)
			build_idx += 1
		else:
			break


func update(dt: float) -> void:
	t -= dt
	if t > 0.0:
		return
	t = float(diff["react"]) * (0.8 + randf() * 0.4)
	var g = game
	if not h.alive:
		return
	if h.skill_points > 0:
		auto_level()
	shop()
	if h.recall > 0:
		if g.time - last_attacked < 1.0:
			h.recall = 0.0
		else:
			return

	var enemies: Array = []
	var allies: Array = []
	for e in g.heroes:
		if e.team != h.team and e.alive and not e.is_untargetable() and Util.dist(h.x, h.z, e.x, e.z) < 13.0:
			enemies.append(e)
		if e.team == h.team and e.alive and e != h and Util.dist(h.x, h.z, e.x, e.z) < 13.0:
			allies.append(e)
	var base: Dictionary = MapLayout.BASES[h.team]
	var at_base := Util.dist(h.x, h.z, base["fountain"][0], base["fountain"][1]) < 12.0

	# ---- retreat / recall logic
	var low: bool = h.hp_pct() < 0.28 or (float(h.def["stats"]["mana"]) > 0.0 and h.mana < 60.0 and h.hp_pct() < 0.6 and enemies.is_empty())
	if at_base and (h.hp_pct() < 0.95 or (float(h.stats["mana"]) > 0.0 and h.mana / float(h.stats["mana"]) < 0.9)):
		idle_at(base["fountain"][0] + (-3.0 if h.team != 0 else 3.0), base["fountain"][1] + (3.0 if h.team != 0 else -3.0))
		return
	if mode == "retreat" and h.hp_pct() > 0.85:
		mode = "lane"
	if low and mode != "retreat":
		var winning := false
		if not enemies.is_empty() and h.hp_pct() > 0.15:
			winning = true
			for e in enemies:
				if e.hp_pct() >= 0.15:
					winning = false
					break
		if not winning:
			mode = "retreat"
	if mode == "retreat":
		h.target = null
		if enemies.is_empty() and g.time - last_attacked > 2.5:
			g.start_recall(h)
			return
		# use escape skills / heal spell
		use_escape(enemies)
		if h.hp_pct() < 0.18 and h.battle_spell == "heal":
			g.cast_spell(h)
		g.move_to(h, base["spawn"][0], base["spawn"][1])
		return

	# ---- fight evaluation
	var my_power := power(h)
	for a in allies:
		my_power += power(a)
	var en_power := 0.0
	for e in enemies:
		en_power += power(e)
	var tower_danger = enemy_tower_danger(h.x, h.z)
	var target = null
	if not enemies.is_empty():
		var favorable: bool = my_power * float(diff["aggression"]) >= en_power * 0.85
		var killable: Array = []
		for e in enemies:
			if e.hp_pct() < 0.3:
				killable.append(e)
		var pool: Array = []
		if favorable:
			pool = enemies
		elif not killable.is_empty() and h.hp_pct() > 0.45:
			pool = killable
		var bs := 1e9
		for e in pool:
			var d := Util.dist(h.x, h.z, e.x, e.z)
			var under_tower = enemy_tower_danger(e.x, e.z)
			if under_tower != null and not (e.hp_pct() < 0.2 and h.hp_pct() > 0.5):
				continue
			var s: float = d * 0.6 + e.hp / 300.0 + (-3.0 if e == focus else 0.0)
			if s < bs:
				bs = s
				target = e
		if target == null and not favorable and h.hp_pct() < 0.6:
			var close := false
			for e in enemies:
				if Util.dist(h.x, h.z, e.x, e.z) < 8.0:
					close = true
					break
			if close:
				# kite back towards our side
				use_escape(enemies)
				g.move_to(h, h.x + (base["spawn"][0] - h.x) * 0.15, h.z + (base["spawn"][1] - h.z) * 0.15)
				h.target = null
				return

	if target != null:
		focus = target
		fight(target, enemies, allies)
		return

	# ---- avoid tower if no minions tanking
	if tower_danger != null and not minions_tanking(tower_danger):
		h.target = null
		var n := Util.norm(h.x - tower_danger.x, h.z - tower_danger.z)
		var off: float = float(tower_danger.stats["range"]) + 4.0
		g.move_to(h, tower_danger.x + n["x"] * off, tower_danger.z + n["z"] * off)
		return

	# ---- objective modes
	var late: bool = g.time > 600.0
	if h.lane == "jungle" and not late and jungle():
		return
	if late and group_objective():
		return
	laning("")


func power(u) -> float:
	if not u.alive:
		return 0.0
	return u.hp / 1000.0 + u.level * 0.35 + u.items.size() * 0.6


func enemy_tower_danger(x: float, z: float):
	for tw in game.towers + game.nexus:
		if not tw.alive or tw.team == h.team:
			continue
		if Util.dist(x, z, tw.x, tw.z) < float(tw.stats["range"]) + 2.0:
			return tw
	return null


func minions_tanking(tw) -> bool:
	var n := 0
	for m in game.units:
		if m.alive and m.kind == "minion" and m.team == h.team and Util.dist(m.x, m.z, tw.x, tw.z) < float(tw.stats["range"]) + 1.0:
			n += 1
	return n >= 2


func idle_at(x: float, z: float) -> void:
	h.target = null
	if Util.dist(h.x, h.z, x, z) > 2.0:
		game.move_to(h, x, z)
	else:
		game.stop(h)


## Hit a target with abilities and attacks.
func fight(tg, enemies: Array, allies: Array) -> void:
	var g = game
	h.target = tg
	if h.cast_lock > 0.0 or h.dash != null:
		return
	var d := Util.dist(h.x, h.z, tg.x, tg.z)
	var hr: float = h.stats["range"]
	# battle spell
	if h.battle_spell == "heal" and h.hp_pct() < 0.3:
		g.cast_spell(h)
	if h.battle_spell == "flash" and tg.hp_pct() < 0.2 and d > hr + 2.0 and d < hr + 6.0 and h.hp_pct() > 0.4:
		g.cast_spell(h, {"dx": tg.x - h.x, "dz": tg.z - h.z})
	for i in [2, 0, 1]:
		if int(h.skill_lv[i]) <= 0 or float(h.cds[i]) > 0.0 or h.mana < h.mana_cost(i):
			continue
		if randf() > float(diff["skillChance"]):
			continue
		if try_ability(i, tg, enemies, allies):
			return
	# reposition for ranged kiting is implicit (attack-move)


func predict(tg, tm: float) -> Dictionary:
	var err: float = diff["aim"]
	var vx := 0.0
	var vz := 0.0
	if tg.moving:
		vx = (tg.x - tg.px) / STEP
		vz = (tg.z - tg.pz) / STEP
	return {"x": tg.x + vx * tm * 0.7 + (randf() - 0.5) * err, "z": tg.z + vz * tm * 0.7 + (randf() - 0.5) * err}


func try_ability(i: int, tg, enemies: Array, allies: Array) -> bool:
	var g = game
	var a: Dictionary = h.ability_def(i)
	var hint: Dictionary = Abilities.AI_HINTS.get(a["id"], {"use": "poke"})
	var d := Util.dist(h.x, h.z, tg.x, tg.z)
	var R: float = a["range"]
	var use: String = hint["use"]
	var hr: float = h.stats["range"]
	match use:
		"poke", "cone":
			if d > R * 0.92:
				return false
			var p := predict(tg, d / float(a.get("speed", 30.0)))
			return g.try_cast(h, i, {"x": p["x"], "z": p["z"]})
		"poke_long":
			if d > 25.0 or (tg.hp_pct() > 0.5 and d > 10.0):
				return false
			var p := predict(tg, d / float(a.get("speed", 30.0)))
			return g.try_cast(h, i, {"x": p["x"], "z": p["z"]})
		"aoe", "engage_aoe":
			if d > R + float(a.get("radius", 2.0)) * 0.5:
				return false
			if i == 2 and tg.hp_pct() > 0.85 and enemies.size() < 2 and h.role != "Mage":
				return false
			var p := predict(tg, 0.5)
			return g.try_cast(h, i, {"x": p["x"], "z": p["z"]})
		"engage":
			if d > R or d < float(hint.get("minRange", 0.0)):
				return false
			if i == 2 and tg.hp_pct() > 0.9 and enemies.size() < 2:
				return false
			return g.try_cast(h, i, {"x": tg.x, "z": tg.z})
		"target", "execute":
			if d > R:
				return false
			if use == "execute" and tg.hp_pct() > 0.6:
				return false
			return g.try_cast(h, i, {"unit": tg})
		"pbaoe", "pbaoe_cc":
			var r: float = a.get("radius", R)
			var n := 0
			for e in enemies:
				if Util.dist(h.x, h.z, e.x, e.z) < r * 0.9:
					n += 1
			if n == 0:
				return false
			if use == "pbaoe_cc" and n < 2 and tg.hp_pct() > 0.5:
				return false
			return g.try_cast(h, i, {})
		"selfbuff":
			if d > hr + 3.0:
				return false
			return g.try_cast(h, i, {})
		"selfbuff_ult":
			if d > hr + 4.0:
				return false
			if h.hp_pct() > 0.75 and tg.hp_pct() > 0.6:
				return false
			return g.try_cast(h, i, {})
		"escape":
			if h.hp_pct() < 0.35 or (d < hr + 1.0 and enemies.size() >= 2):
				return g.try_cast(h, i, {})
			return false
		"escape_dash":
			if h.hp_pct() < 0.4 and d < 5.0:
				var b: Dictionary = MapLayout.BASES[h.team]
				return g.try_cast(h, i, {"x": b["spawn"][0], "z": b["spawn"][1]})
			if d < 4.0 and not h.def.get("melee", true):
				return g.try_cast(h, i, {"x": h.x - (tg.x - h.x), "z": h.z - (tg.z - h.z)})
			return false
		"heal_aoe":
			var hurt: Array = []
			for al in allies + [h]:
				if al.hp_pct() < 0.7 and Util.dist(h.x, h.z, al.x, al.z) < R:
					hurt.append(al)
			if not hurt.is_empty():
				return g.try_cast(h, i, {"x": hurt[0].x, "z": hurt[0].z})
			if d < R:
				return g.try_cast(h, i, {"x": tg.x, "z": tg.z})
			return false
		"team_heal":
			for al in allies + [h]:
				if al.hp_pct() < 0.45 and Util.dist(h.x, h.z, al.x, al.z) < R:
					return g.try_cast(h, i, {})
			return false
	return false


func use_escape(enemies: Array) -> void:
	var g = game
	for i in 3:
		var a: Dictionary = h.ability_def(i)
		var hint = Abilities.AI_HINTS.get(a["id"], null)
		if hint == null or int(h.skill_lv[i]) <= 0 or float(h.cds[i]) > 0.0 or h.mana < h.mana_cost(i):
			continue
		if hint["use"] == "escape" and not enemies.is_empty():
			g.try_cast(h, i, {})
			return
		if hint["use"] == "escape_dash" and not enemies.is_empty():
			var b: Dictionary = MapLayout.BASES[h.team]
			g.try_cast(h, i, {"x": b["spawn"][0], "z": b["spawn"][1]})
			return
		if hint["use"] == "team_heal" and h.hp_pct() < 0.35:
			g.try_cast(h, i, {})
			return
	if h.battle_spell == "flash" and h.hp_pct() < 0.15:
		for e in enemies:
			if Util.dist(h.x, h.z, e.x, e.z) < 4.0:
				var b: Dictionary = MapLayout.BASES[h.team]
				g.cast_spell(h, {"dx": b["spawn"][0] - h.x, "dz": b["spawn"][1] - h.z})
				break


## Farm and push the assigned lane.
func laning(lane_override: String) -> void:
	var g = game
	var lane: String = lane_override if lane_override != "" else lane_name()
	# find front-most allied minion in lane
	var path := MapLayout.lane_path(h.team, lane)
	var front = null
	var fp := -1.0
	for m in g.units:
		if not m.alive or m.kind != "minion" or m.team != h.team or m.lane != lane:
			continue
		var wpt: Dictionary = path[mini(m.wp, path.size() - 1)]
		var prog: float = m.wp * 1000.0 - Util.dist(m.x, m.z, wpt["x"], wpt["z"])
		if prog > fp:
			fp = prog
			front = m
	# enemies to farm near me
	var farm_r: float = float(h.stats["range"]) + 6.0
	var best = null
	var bs := 1e9
	for u in g.units:
		if not g.can_target(h, u) or u.kind == "hero":
			continue
		if u.team == 2:
			continue
		var d := Util.dist(h.x, h.z, u.x, u.z)
		if d > farm_r:
			continue
		var structure: bool = u.kind == "tower" or u.kind == "nexus"
		if structure and not minions_tanking(u):
			continue
		var s: float = d + u.hp / 150.0 - (3.0 if structure else 0.0)
		if s < bs:
			bs = s
			best = u
	# poke enemy heroes in range (handled by fight when favorable); farm otherwise
	if best != null:
		h.target = best
		# use farm skills on clumps
		if h.mana > float(h.stats["mana"]) * 0.5 or float(h.def["stats"]["mana"]) == 0.0:
			for i in 2:
				var a: Dictionary = h.ability_def(i)
				var hint = Abilities.AI_HINTS.get(a["id"], null)
				if hint == null or not hint.get("farm", false) or int(h.skill_lv[i]) <= 0 or float(h.cds[i]) > 0.0:
					continue
				var clump := 0
				for u in g.enemies_of(h, best.x, best.z, 3.5):
					if u.kind == "minion" or u.kind == "monster":
						clump += 1
				if clump >= 3 and Util.dist(h.x, h.z, best.x, best.z) < float(a["range"]):
					g.try_cast(h, i, {"x": best.x, "z": best.z})
					break
		return
	h.target = null
	if front != null:
		# stand slightly behind the minion wave
		var b: Dictionary = MapLayout.BASES[h.team]
		var n := Util.norm(b["spawn"][0] - front.x, b["spawn"][1] - front.z)
		var back := 1.5 if h.def.get("melee", true) else 3.5
		g.move_to(h, front.x + n["x"] * back + (h.slot - 2) * 0.6, front.z + n["z"] * back)
	else:
		# wait at outermost alive allied tower of lane
		var tw = null
		for x in g.towers:
			if x.alive and x.team == h.team and x.lane == lane and (tw == null or x.tier < tw.tier):
				tw = x
		if tw != null:
			var b: Dictionary = MapLayout.BASES[h.team]
			var n := Util.norm(tw.x - b["spawn"][0], tw.z - b["spawn"][1])
			g.move_to(h, tw.x + n["x"] * 3.0, tw.z + n["z"] * 3.0)
		else:
			# push towards enemy along lane path
			var tgt: Dictionary = path[path.size() - 1]
			g.move_to(h, tgt["x"], tgt["z"])


func jungle() -> bool:
	var g = game
	# gank: if an enemy hero is low and near our lanes within 30
	var victim = null
	for e in g.heroes:
		if e.team != h.team and e.alive and e.hp_pct() < 0.45 and Util.dist(h.x, h.z, e.x, e.z) < 30.0 and enemy_tower_danger(e.x, e.z) == null:
			victim = e
			break
	if victim != null and h.level >= 4:
		g.move_to(h, victim.x, victim.z)
		h.target = null
		return true
	var c = null
	var cd := 1e9
	for cp in g.camps:
		var cu = cp["unit"]
		if cu == null or not cu.alive:
			continue
		var my_side: bool = int(cp["side"]) == h.team or int(cp["side"]) == 2
		if not (my_side or h.level >= 6):
			continue
		if cp["type"] == "wyrm" and h.level < 11:
			continue
		if cp["type"] == "golem" and h.level < 5:
			continue
		var dd := Util.dist(h.x, h.z, cp["x"], cp["z"])
		if dd < cd:
			cd = dd
			c = cp
	if c == null:
		return false
	var m = c["unit"]
	if Util.dist(h.x, h.z, m.x, m.z) < float(h.stats["range"]) + m.radius + 3.0:
		h.target = m
		for i in 2:
			if int(h.skill_lv[i]) > 0 and float(h.cds[i]) <= 0.0 and h.mana >= h.mana_cost(i):
				var a: Dictionary = h.ability_def(i)
				var hint = Abilities.AI_HINTS.get(a["id"], null)
				if hint != null and hint["use"] in ["target", "engage", "cone", "pbaoe", "poke", "aoe"]:
					g.try_cast(h, i, {"unit": m, "x": m.x, "z": m.z})
	else:
		h.target = null
		g.move_to(h, m.x, m.z)
	return true


func group_objective() -> bool:
	var g = game
	# contest wyrm when available and team is healthy
	var wyrm = null
	for c in g.camps:
		if c["type"] == "wyrm" and c["unit"] != null and c["unit"].alive:
			wyrm = c
			break
	var team_alive := 0
	var enemy_alive := 0
	for x in g.heroes:
		if x.alive:
			if x.team == h.team:
				team_alive += 1
			else:
				enemy_alive += 1
	if wyrm != null and team_alive >= enemy_alive and team_alive >= 3:
		var m = wyrm["unit"]
		if Util.dist(h.x, h.z, m.x, m.z) < float(h.stats["range"]) + m.radius + 2.0:
			h.target = m
		else:
			h.target = null
			g.move_to(h, m.x, m.z)
		return true
	# push lane with most progress (fewest enemy towers)
	if push_lane == "" or g.time > push_lane_t:
		var best := "mid"
		var bc := 99
		for l in MapLayout.LANE_NAMES:
			var c := 0
			for tw in g.towers:
				if tw.alive and tw.team != h.team and tw.lane == l:
					c += 1
			if c > 0 and c < bc:
				bc = c
				best = l
		push_lane = best
		push_lane_t = g.time + 40.0
	laning(push_lane)
	return true


func clear_refs() -> void:
	game = null
	h = null
	focus = null
	last_attacker = null
