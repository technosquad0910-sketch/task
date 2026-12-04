class_name LoeGame
extends RefCounted
## Game simulation: the authoritative match state. Renderer-agnostic.
## 1:1 port of web/src/core/game.js. Fixed timestep (STEP). All gameplay rules
## live here and in abilities.gd / ai.gd. No Node/scene dependencies so it can
## run headless.
##
## Events: game.on("death", func(e: Dictionary): ...) ; emitted with
## emit_event(name, data). Event names and payload keys match the JS version:
## skillUp spawn announce damage heal death heroKill gameOver gold levelUp buy
## sell cast spell recallStart recallCancel recallDone respawn attack vfx shake

const Util = preload("res://scripts/core/util.gd")
const MapLayout = preload("res://scripts/core/map_layout.gd")
const NavGrid = preload("res://scripts/core/nav_grid.gd")
const UnitScript = preload("res://scripts/core/unit.gd")
const HeroScript = preload("res://scripts/core/hero.gd")
const ProjectileScript = preload("res://scripts/core/projectile.gd")
const Abilities = preload("res://scripts/core/abilities.gd")
const AI = preload("res://scripts/core/ai.gd")

const STEP := 1.0 / 30.0
const TEAM_BLUE := 0
const TEAM_RED := 1
const TEAM_NEUTRAL := 2

var heroes_data: Dictionary = {}
var hero_defs: Dictionary = {}
var items_data: Dictionary = {}
var items_by_id: Dictionary = {}
var balance: Dictionary = {}
var difficulty: String = "normal"
var time: float = 0.0
var units: Array = []
var projectiles: Array = []
var timers: Array = []  # [{t, fn: Callable}]
var listeners: Dictionary = {}  # event -> Array[Callable]
var over: bool = false
var winner: int = -1
var kills: Array = [0, 0]
var team_buff: Array = [null, null]
var next_wave: float = 0.0
var wave_count: int = 0
var obstacles: Array = []
var tower_defs: Array = []
var nav = null  # NavGrid
var towers: Array = []
var nexus: Array = []
var camps: Array = []
var heroes: Array = []
var player = null  # Hero


## Loads res://data/{heroes,items,balance}.json -> {heroes, items, balance}
static func load_data(dir: String = "res://data") -> Dictionary:
	return {
		"heroes": _load_json(dir + "/heroes.json"),
		"items": _load_json(dir + "/items.json"),
		"balance": _load_json(dir + "/balance.json"),
	}


static func _load_json(path: String) -> Dictionary:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("LoeGame: cannot open %s (run tools/sync_godot_assets.sh)" % path)
		return {}
	var txt := f.get_as_text()
	f.close()
	var parsed = JSON.parse_string(txt)
	if parsed == null or not (parsed is Dictionary):
		push_error("LoeGame: invalid JSON in %s" % path)
		return {}
	return parsed


## cfg: {heroes_data, items_data, balance, blue:[ids], red:[ids], player:id,
##       difficulty:"easy|normal|hard", spell:"flash|heal"}
func _init(cfg: Dictionary) -> void:
	UnitScript.reset_ids()
	heroes_data = cfg["heroes_data"]
	for hd in heroes_data["heroes"]:
		hero_defs[hd["id"]] = hd
	items_data = cfg["items_data"]
	for it in items_data["items"]:
		items_by_id[it["id"]] = it
	balance = cfg["balance"]
	difficulty = cfg.get("difficulty", "normal")
	var player_spell: String = cfg.get("spell", "flash")
	next_wave = float(balance["minion"]["firstWave"])

	obstacles = MapLayout.build_obstacles()
	tower_defs = MapLayout.tower_layout()
	var statics: Array = []
	for t in tower_defs:
		statics.append({"x": t["x"], "z": t["z"], "r": 1.6})
	for b in MapLayout.BASES:
		statics.append({"x": b["nexus"][0], "z": b["nexus"][1], "r": 3.2})
	nav = NavGrid.new(obstacles, statics)

	spawn_structures()
	spawn_camps()
	heroes = []
	_spawn_team(TEAM_BLUE, cfg["blue"])
	_spawn_team(TEAM_RED, cfg["red"])
	var player_hero: String = cfg.get("player", "")
	player = null
	for h in heroes:
		if h.team == TEAM_BLUE and h.hero_id == player_hero:
			player = h
			break
	if player == null:
		player = heroes[0]
	player.is_player = true
	player.battle_spell = player_spell
	# AI for everyone else (player can toggle auto-pilot too)
	for team in [0, 1]:
		var hs: Array = []
		for h in heroes:
			if h.team == team:
				hs.append(h)
		AI.assign_lanes(hs)
		for h in hs:
			h.ai = AI.new(self, h)
			if h.is_player:
				h.battle_spell = player_spell
			else:
				h.battle_spell = "heal" if (h.role == "Support" or h.role == "Tank") else "flash"


func _spawn_team(team: int, ids: Array) -> void:
	var b: Dictionary = MapLayout.BASES[team]
	for i in ids.size():
		var sx: float = b["spawn"][0] + (i - 2) * 1.6 * (-1.0 if team != 0 else 1.0)
		var sz: float = b["spawn"][1] + (i - 2) * 1.2
		var h = HeroScript.new().setup_hero(hero_defs[ids[i]], team, sx, sz, self)
		h.slot = i
		units.append(h)
		heroes.append(h)


## Breaks reference cycles (heroes <-> game, units <-> targets, closures).
func dispose() -> void:
	for u in units:
		u.clear_refs()
	for h in heroes:
		h.clear_refs()
	for p in projectiles:
		p.clear_refs()
	units.clear()
	heroes.clear()
	towers.clear()
	nexus.clear()
	projectiles.clear()
	timers.clear()
	listeners.clear()
	for c in camps:
		c["unit"] = null
	player = null


# ------------------------------------------------------------ events
func on(ev: String, fn: Callable) -> void:
	if not listeners.has(ev):
		listeners[ev] = []
	listeners[ev].append(fn)


func emit_event(ev: String, data: Dictionary) -> void:
	var l = listeners.get(ev, null)
	if l == null:
		return
	for fn in l:
		fn.call(data)


func vfx(type: String, data: Dictionary) -> void:
	var d := data.duplicate()
	d["type"] = type
	emit_event("vfx", d)


func schedule(delay: float, fn: Callable) -> void:
	timers.append({"t": time + delay, "fn": fn})


# ------------------------------------------------------------ spawning
func spawn_structures() -> void:
	var tb: Dictionary = balance["tower"]
	towers = []
	for t in tower_defs:
		var u = UnitScript.new().setup({"kind": "tower", "team": t["team"], "x": t["x"], "z": t["z"], "radius": 1.6, "static": true,
			"melee": false, "projectile": "tower",
			"base": {"hp": tb["baseHp"] if int(t["tier"]) == 2 else tb["hp"], "atk": tb["atk"], "armor": tb["armor"], "mdef": tb["mdef"],
				"as": tb["as"], "range": tb["range"], "ms": 0.0}})
		u.lane = t["lane"]
		u.tier = int(t["tier"])
		u.gold_value = float(tb["gold"])
		u.recompute_stats()
		u.hp = u.stats["hp"]
		units.append(u)
		towers.append(u)
	var nb: Dictionary = balance["nexus"]
	nexus = []
	for b in MapLayout.BASES:
		var u = UnitScript.new().setup({"kind": "nexus", "team": b["team"], "x": b["nexus"][0], "z": b["nexus"][1], "radius": 3.2,
			"static": true, "melee": false, "projectile": "tower",
			"base": {"hp": nb["hp"], "atk": nb["atk"], "armor": nb["armor"], "mdef": nb["mdef"], "as": nb["as"], "range": nb["range"], "ms": 0.0}})
		u.recompute_stats()
		u.hp = u.stats["hp"]
		units.append(u)
		nexus.append(u)


func spawn_camps() -> void:
	camps = []
	for c in MapLayout.camp_layout():
		var cc: Dictionary = c.duplicate()
		cc["unit"] = null
		var md: Dictionary = balance["monsters"][cc["type"]]
		cc["respawnAt"] = float(md.get("spawn", 0.0))
		camps.append(cc)


func spawn_monster(camp: Dictionary) -> void:
	var md: Dictionary = balance["monsters"][camp["type"]]
	var scale := 1.0 + floorf(time / 60.0) * 0.06
	var u = UnitScript.new().setup({"kind": "monster", "team": TEAM_NEUTRAL, "x": camp["x"], "z": camp["z"], "radius": md["radius"], "melee": true,
		"base": {"hp": md["hp"] * scale, "atk": md["atk"] * scale, "armor": md["armor"], "mdef": md["mdef"], "as": md["as"],
			"range": md["range"], "ms": 6.0, "regen": 0.0},
		"gold": md["gold"], "xp": md["xp"] * scale})
	u.recompute_stats()
	u.hp = u.stats["hp"]
	u.monster_type = camp["type"]
	u.camp = camp
	u.name = md["name"]
	u.home_x = camp["x"]
	u.home_z = camp["z"]
	u.face = randf() * 6.28
	camp["unit"] = u
	units.append(u)
	emit_event("spawn", {"unit": u})
	if camp["type"] == "wyrm" or camp["type"] == "golem":
		emit_event("announce", {"text": "%s has appeared!" % md["name"], "kind": "objective"})


func spawn_wave() -> void:
	wave_count += 1
	var m: Dictionary = balance["minion"]
	var scale: float = 1.0 + (time / 60.0) * float(m["scalePerMinute"])
	var siege: bool = wave_count % int(m["siegeEvery"]) == 0
	for team in [0, 1]:
		var empowered: bool = team_buff[team] != null and team_buff[team]["type"] == "wyrm"
		for lane in MapLayout.LANE_NAMES:
			var path := MapLayout.lane_path(team, lane)
			var types: Array = ["melee", "melee", "melee", "caster", "caster"]
			if siege:
				types.append("siege")
			# super minions when the enemy lost the base tower of this lane
			var enemy_base = null
			for t in towers:
				if t.team != team and t.lane == lane and t.tier == 2:
					enemy_base = t
					break
			var super_m: bool = enemy_base != null and not enemy_base.alive
			for i in types.size():
				var type: String = types[i]
				schedule(i * 0.9, _make_minion_spawner(team, lane, path, type, super_m, scale, empowered))


func _make_minion_spawner(team: int, lane: String, path: Array, type: String, super_m: bool, scale: float, empowered: bool) -> Callable:
	return func() -> void:
		var m: Dictionary = balance["minion"]
		var d: Dictionary = m[type]
		var k: float = (1.6 if super_m else 1.0) * scale * (1.3 if empowered else 1.0)
		var proj := ""
		if type != "melee":
			proj = "cannon" if type == "siege" else "bolt"
		var u = UnitScript.new().setup({"kind": "minion", "team": team,
			"x": path[0]["x"] + (randf() - 0.5), "z": path[0]["z"] + (randf() - 0.5),
			"radius": d["radius"] * (1.25 if super_m else 1.0),
			"melee": type == "melee", "projectile": proj,
			"base": {"hp": d["hp"] * k, "atk": d["atk"] * k, "armor": d["armor"], "mdef": d["mdef"], "as": d["as"], "range": d["range"], "ms": d["ms"]},
			"gold": d["gold"], "xp": d["xp"]})
		u.recompute_stats()
		u.hp = u.stats["hp"]
		u.minion_type = type
		u.lane = lane
		u.lane_path = path
		u.wp = 1
		u.super_minion = super_m
		units.append(u)
		emit_event("spawn", {"unit": u})


# ------------------------------------------------------------ queries
func enemies_of(u, x: float, z: float, r: float, filter: String = "") -> Array:
	var out: Array = []
	var r2 := r * r
	for o in units:
		if not o.alive or o.team == u.team:
			continue
		if u.team != TEAM_NEUTRAL and o.team == TEAM_NEUTRAL and filter == "noNeutral":
			continue
		var rr: float = r + o.radius
		var lim: float = r2 if filter == "center" else rr * rr
		if Util.dist2(x, z, o.x, o.z) > lim:
			continue
		out.append(o)
	return out


func allies_of(u, x: float, z: float, r: float, heroes_only: bool = false) -> Array:
	var out: Array = []
	for o in units:
		if not o.alive or o.team != u.team:
			continue
		if heroes_only and o.kind != "hero":
			continue
		if Util.dist(x, z, o.x, o.z) <= r + o.radius:
			out.append(o)
	return out


func can_target(attacker, t) -> bool:
	if t == null or not t.alive or t.team == attacker.team:
		return false
	if t.is_untargetable():
		return false
	if t.invuln:
		return false
	if t.kind == "hero" and t.respawn_timer > 0:
		return false
	return true


func hero_by_id(uid: int):
	for h in heroes:
		if h.id == uid:
			return h
	return null


# structure protection: tower invulnerable until previous tier in lane falls
func update_invulnerability() -> void:
	for t in towers:
		if not t.alive:
			continue
		var inv := false
		if t.tier > 0:
			for o in towers:
				if o.alive and o.team == t.team and o.lane == t.lane and o.tier == t.tier - 1:
					inv = true
					break
		t.invuln = inv
	for nx in nexus:
		var base_down := false
		for t in towers:
			if not t.alive and t.team == nx.team and t.tier == 2:
				base_down = true
				break
		nx.invuln = not base_down


# ------------------------------------------------------------ combat
func damage(src, target, amount: float, dtype: String = "phys", opts: Dictionary = {}) -> float:
	if not target.alive or target.invuln or amount <= 0.0:
		return 0.0
	if target.kind == "hero" and target.respawn_timer > 0:
		return 0.0
	var dmg := amount
	if dtype == "phys":
		var pen: float = src.stats["ppen"] if src != null else 0.0
		var d := maxf(0.0, float(target.stats["armor"]) - pen)
		dmg *= 120.0 / (120.0 + d)
	elif dtype == "magic":
		var pen: float = src.stats["mpen"] if src != null else 0.0
		var d := maxf(0.0, float(target.stats["mdef"]) - pen)
		dmg *= 120.0 / (120.0 + d)
	# structures: backdoor protection (no attacking minions nearby)
	if (target.kind == "tower" or target.kind == "nexus") and src != null:
		var minions_near := false
		for m in units:
			if m.alive and m.kind == "minion" and m.team == src.team and Util.dist2(m.x, m.z, target.x, target.z) < 121.0:
				minions_near = true
				break
		if not minions_near:
			dmg *= 0.4
		if src.kind == "hero" and opts.get("skill", false):
			dmg *= 0.5
		if target.kind == "tower" and target.tier == 0 and time < 300.0:
			dmg *= 0.6  # early fortification
	var tdr: float = target.stats.get("dr", 0.0)
	if tdr != 0.0:
		dmg *= 1.0 - clampf(tdr, 0.0, 0.8)
	# shields
	var absorbed := 0.0
	for sh in target.shields:
		if dmg <= 0.0:
			break
		var a := minf(float(sh["amount"]), dmg)
		sh["amount"] = float(sh["amount"]) - a
		dmg -= a
		absorbed += a
	var keep: Array = []
	for sh in target.shields:
		if float(sh["amount"]) > 0.5:
			keep.append(sh)
	target.shields = keep
	target.hp -= dmg
	target.last_damaged_at = time
	if src != null:
		target.last_hit_by = src
		if src.kind == "hero":
			if target.kind == "hero":
				src.last_attack_on_hero = time
			target.damagers[src.id] = time
			src.dmg_dealt += dmg + absorbed
			# lifesteal / spell vamp
			var ls := 0.0
			if opts.get("attack", false):
				ls = src.stats["lifesteal"]
			elif opts.get("skill", false):
				ls = src.stats["spellvamp"]
			if ls > 0.0:
				heal(src, src, (dmg + absorbed) * ls, true)
		# reflect (thornmail) on basic attacks
		if opts.get("attack", false) and float(target.stats["reflect"]) > 0.0 and src.alive and src.kind == "hero":
			damage(target, src, (dmg + absorbed) * float(target.stats["reflect"]), "magic", {"reflect": true})
		if target.ai != null and src.team != target.team:
			target.ai.on_damaged(src)
		if target.kind == "monster" and target.aggro == null:
			target.aggro = src
	if target.kind == "hero" and target.recall > 0:
		target.recall = 0.0
		emit_event("recallCancel", {"unit": target})
	emit_event("damage", {"src": src, "target": target, "amount": dmg + absorbed, "dtype": dtype,
		"crit": bool(opts.get("crit", false)), "attack": bool(opts.get("attack", false))})
	if target.hp <= 0.0:
		kill(target, src)
	return dmg + absorbed


func heal(src, target, amount: float, silent: bool = false) -> void:
	if not target.alive:
		return
	var before: float = target.hp
	target.hp = minf(float(target.stats["hp"]), target.hp + amount)
	if not silent and target.hp - before > 1.0:
		emit_event("heal", {"src": src, "target": target, "amount": target.hp - before})


func kill(u, src) -> void:
	if not u.alive:
		return
	u.alive = false
	u.hp = 0.0
	u.death_time = time
	u.target = null
	u.dash = null
	u.buffs = []
	u.shields = []
	var B := balance
	var killer_hero = src if (src != null and src.kind == "hero") else null
	# credit to last hero damager if killed by tower/minion shortly after hero damage
	if killer_hero == null and u.kind == "hero":
		var best = null
		var bt := -1.0
		for did in u.damagers:
			var t: float = u.damagers[did]
			if time - t < 10.0 and t > bt:
				bt = t
				best = hero_by_id(did)
		if best != null and best.team != u.team:
			killer_hero = best
	emit_event("death", {"unit": u, "killer": src, "killerHero": killer_hero})

	if u.kind == "hero":
		u.deaths += 1
		u.respawn_timer = float(B["respawnBase"]) + float(B["respawnPerLevel"]) * u.level + minf(20.0, time / 60.0)
		u.alive = false
		u.recall = 0.0
		var streak_bonus: float = mini(u.streak, 6) * 40.0
		u.streak = 0
		var enemy_team: int = 1 - u.team
		kills[enemy_team] += 1
		var assists: Array = []
		for did in u.damagers:
			var t: float = u.damagers[did]
			if time - t > 10.0:
				continue
			var h = hero_by_id(did)
			if h != null and h != killer_hero and h.team == enemy_team:
				assists.append(h)
		# supports/healers nearby also get assists
		for h in heroes:
			if h.team == enemy_team and h.alive and h != killer_hero and not assists.has(h) and Util.dist(h.x, h.z, u.x, u.z) < 12.0:
				assists.append(h)
		if killer_hero != null:
			killer_hero.kills += 1
			killer_hero.streak += 1
			give_gold(killer_hero, float(B["heroKillGold"]) + streak_bonus)
		for a in assists:
			a.assists += 1
			give_gold(a, float(B["assistGold"]))
		share_xp(u, float(B["heroKillXp"]) + u.level * 25.0, enemy_team, killer_hero)
		emit_event("heroKill", {"victim": u, "killer": killer_hero if killer_hero != null else src, "assists": assists})
		u.damagers.clear()
	elif u.kind == "minion" or u.kind == "monster":
		var enemy_team: int
		if u.team == TEAM_NEUTRAL:
			if killer_hero != null:
				enemy_team = killer_hero.team
			elif src != null:
				enemy_team = src.team
			else:
				enemy_team = 0
		else:
			enemy_team = 1 - u.team
		if killer_hero != null:
			killer_hero.cs += 1
			give_gold(killer_hero, u.gold_value)
		else:
			var near: Array = []
			for h in heroes:
				if h.alive and h.team == enemy_team and Util.dist(h.x, h.z, u.x, u.z) < float(B["goldShareRadius"]):
					near.append(h)
			for h in near:
				give_gold(h, (u.gold_value * 0.6) / near.size(), true)
		share_xp(u, u.xp_value, enemy_team, killer_hero)
		if u.kind == "monster":
			on_monster_killed(u, killer_hero, enemy_team)
	elif u.kind == "tower":
		var enemy_team: int = 1 - u.team
		for h in heroes:
			if h.team == enemy_team:
				give_gold(h, float(B["tower"]["teamGold"]), true)
		if killer_hero != null:
			give_gold(killer_hero, float(B["tower"]["gold"]))
		emit_event("announce", {"text": "An allied turret has been destroyed!" if u.team == 0 else "An enemy turret has been destroyed!",
			"kind": "bad" if u.team == player.team else "good"})
	elif u.kind == "nexus":
		over = true
		winner = 1 - u.team
		emit_event("gameOver", {"winner": winner})


func on_monster_killed(u, killer, team: int) -> void:
	var md: Dictionary = balance["monsters"][u.monster_type]
	u.camp["unit"] = null
	u.camp["respawnAt"] = time + float(md["respawn"])
	if md.has("teamGold"):
		for h in heroes:
			if h.team == team:
				give_gold(h, float(md["teamGold"]), true)
	if u.monster_type == "ember" or u.monster_type == "frost":
		if killer != null:
			var st: Dictionary = {"cdr": 0.2, "manaRegen": 10.0} if u.monster_type == "frost" else {"atk": 15.0}
			killer.add_buff({"id": "buff_" + u.monster_type, "jungle": u.monster_type,
				"dur": float(balance["buffs"][u.monster_type]["duration"]), "stats": st})
	if u.monster_type == "wyrm":
		var dur: float = balance["buffs"]["wyrm"]["duration"]
		team_buff[team] = {"type": "wyrm", "until": time + dur}
		for h in heroes:
			if h.team == team:
				h.add_buff({"id": "buff_wyrm", "jungle": "wyrm", "dur": dur, "stats": {"atk": 30.0, "mp": 40.0, "regen": 20.0}})
	if md.has("teamGold"):
		var mine: bool = team == player.team
		emit_event("announce", {"text": ("Your team slew the %s!" if mine else "The enemy slew the %s!") % md["name"],
			"kind": "good" if mine else "bad"})


func give_gold(h, amount: float, silent: bool = false) -> void:
	h.gold += amount
	h.gold_earned += amount
	if not silent:
		emit_event("gold", {"unit": h, "amount": amount})


func share_xp(victim, xp: float, team: int, killer) -> void:
	var near: Array = []
	for h in heroes:
		if h.alive and h.team == team and Util.dist(h.x, h.z, victim.x, victim.z) < float(balance["xpShareRadius"]):
			near.append(h)
	if killer != null and killer.alive and not near.has(killer):
		near.append(killer)
	if near.is_empty():
		return
	var each: float = (xp * (1.0 + 0.15 * (near.size() - 1))) / near.size()
	for h in near:
		give_xp(h, each)


func give_xp(h, xp: float) -> void:
	var B := balance
	var max_level: int = int(B["maxLevel"])
	if h.level >= max_level:
		return
	h.xp += xp
	var table: Array = B["xpTable"]
	while h.level < max_level and h.xp >= float(table[h.level]):
		h.level += 1
		h.skill_points += 1
		h.recompute_stats()
		h.hp = minf(float(h.stats["hp"]), h.hp + float(h.def["stats"]["hpGrow"]))
		h.mana = minf(float(h.stats["mana"]), h.mana + float(h.def["stats"]["manaGrow"]))
		emit_event("levelUp", {"unit": h})
		if h.ai != null and not h.is_player:
			h.ai.auto_level()
		elif h.is_player and h.auto_skill:
			h.ai.auto_level()


# ------------------------------------------------------------ actions
func buy_item(h, item_id: String) -> bool:
	var it = items_by_id.get(item_id, null)
	if it == null or h.gold < float(it["cost"]) or h.items.size() >= 6:
		return false
	if it.get("boots", false):
		for x in h.items:
			if items_by_id[x].get("boots", false):
				return false
	h.gold -= float(it["cost"])
	h.items.append(item_id)
	h.recompute_stats()
	emit_event("buy", {"unit": h, "item": it})
	return true


func sell_item(h, idx: int) -> bool:
	if idx < 0 or idx >= h.items.size():
		return false
	var item_id: String = h.items[idx]
	h.items.remove_at(idx)
	h.gold += floorf(float(items_by_id[item_id]["cost"]) * 0.6)
	h.recompute_stats()
	emit_event("sell", {"unit": h})
	return true


## Order a unit to move along the nav grid.
func move_to(u, x: float, z: float) -> void:
	x = clampf(x, -MapLayout.BOUND + 1.0, MapLayout.BOUND - 1.0)
	z = clampf(z, -MapLayout.BOUND + 1.0, MapLayout.BOUND - 1.0)
	if u.goal != null and absf(u.goal["x"] - x) < 1.2 and absf(u.goal["z"] - z) < 1.2 and u.path != null and not u.path.is_empty():
		return
	u.goal = {"x": x, "z": z}
	u.path = nav.find_path(u.x, u.z, x, z)


func stop(u) -> void:
	u.goal = null
	u.path = null


func try_cast(h, idx: int, aim: Dictionary = {}) -> bool:
	if not h.alive or h.respawn_timer > 0:
		return false
	if int(h.skill_lv[idx]) <= 0 or float(h.cds[idx]) > 0.0 or h.is_silenced() or h.dash != null:
		return false
	var cost: float = h.mana_cost(idx)
	if h.mana < cost:
		return false
	var ok: bool = Abilities.cast_ability(self, h, idx, aim)
	if not ok:
		return false
	h.mana -= cost
	var cd: float = Util.level_value(h.ability_def(idx)["cd"], int(h.skill_lv[idx])) * (1.0 - float(h.stats["cdr"]))
	h.cds[idx] = cd
	h.cd_max[idx] = cd
	h.anim_cast = 0.0001
	h.cast_index = idx
	h.cast_lock = maxf(h.cast_lock, 0.18)
	if h.recall > 0:
		h.recall = 0.0
	if h.hero_id == "lyra":
		h.passive["ready"] = true
	emit_event("cast", {"unit": h, "index": idx})
	return true


func cast_spell(h, aim: Dictionary = {}) -> bool:
	if not h.alive or h.spell_cd > 0 or h.is_stunned():
		return false
	var sp: Dictionary = balance["battleSpells"][h.battle_spell]
	if h.battle_spell == "flash":
		var dx: float
		var dz: float
		if aim.has("dx"):
			dx = aim["dx"]
			dz = aim["dz"]
		else:
			dx = sin(h.face)
			dz = cos(h.face)
		var n := Util.norm(dx, dz)
		var rng: float = sp["range"]
		var tx: float = h.x + n["x"] * rng
		var tz: float = h.z + n["z"] * rng
		var k := 0
		while k < 10 and nav.is_blocked(tx, tz):
			tx -= n["x"] * 0.5
			tz -= n["z"] * 0.5
			k += 1
		vfx("blink", {"x": h.x, "z": h.z, "color": "#ffe680"})
		h.x = tx
		h.z = tz
		h.px = tx
		h.pz = tz
		h.path = null
		h.goal = null
		vfx("blink", {"x": tx, "z": tz, "color": "#ffe680"})
	else:
		for a in allies_of(h, h.x, h.z, 8.0, true):
			heal(h, a, float(a.stats["hp"]) * 0.15)
		vfx("heal", {"x": h.x, "z": h.z, "radius": 8.0, "color": "#7dff9a"})
	h.spell_cd = float(sp["cd"])
	emit_event("spell", {"unit": h, "spell": h.battle_spell})
	return true


func start_recall(h) -> void:
	if not h.alive or h.recall > 0:
		return
	h.recall = float(balance["recallTime"])
	stop(h)
	h.target = null
	emit_event("recallStart", {"unit": h})


# ------------------------------------------------------------ simulation step
func update(dt: float) -> void:
	if over:
		return
	time += dt
	# timers
	if not timers.is_empty():
		var due: Array = []
		var rest: Array = []
		for t in timers:
			if t["t"] <= time:
				due.append(t)
			else:
				rest.append(t)
		if not due.is_empty():
			timers = rest
			for t in due:
				var fn: Callable = t["fn"]
				fn.call()
	if time >= next_wave:
		spawn_wave()
		next_wave += float(balance["minion"]["interval"])
	for c in camps:
		if c["unit"] == null and time >= float(c["respawnAt"]):
			spawn_monster(c)
	for tb in [0, 1]:
		if team_buff[tb] != null and time > float(team_buff[tb]["until"]):
			team_buff[tb] = null
	update_invulnerability()

	for u in units:
		u.px = u.x
		u.pz = u.z

	for u in units:
		if u.kind == "hero":
			update_hero(u, dt)
		if not u.alive:
			continue
		update_buffs(u, dt)
		if u.kind == "minion":
			AI.minion_think(self, u, dt)
		elif u.kind == "tower" or u.kind == "nexus":
			AI.tower_think(self, u, dt)
		elif u.kind == "monster":
			AI.monster_think(self, u, dt)
		update_combat(u, dt)
		update_movement(u, dt)
	separate()
	update_projectiles(dt)
	update_fountains(dt)
	# cleanup dead non-heroes after a delay (renderer plays death anim)
	var keep: Array = []
	for u in units:
		if u.alive or u.kind == "hero" or u.kind == "tower" or u.kind == "nexus" or time - u.death_time < 1.5:
			keep.append(u)
		else:
			# drop references held by the corpse so it can be freed
			u.target = null
			u.wind_target = null
			u.last_hit_by = null
			u.aggro = null
	units = keep
	var pk: Array = []
	for p in projectiles:
		if p.alive:
			pk.append(p)
	projectiles = pk


func update_hero(h, dt: float) -> void:
	if not h.alive:
		h.respawn_timer -= dt
		if h.respawn_timer <= 0.0:
			var b: Dictionary = MapLayout.BASES[h.team]
			h.alive = true
			h.respawn_timer = 0.0
			h.x = b["spawn"][0] + (randf() - 0.5) * 3.0
			h.px = h.x
			h.z = b["spawn"][1] + (randf() - 0.5) * 3.0
			h.pz = h.z
			h.recompute_stats()
			h.hp = h.stats["hp"]
			h.mana = h.stats["mana"]
			h.path = null
			h.goal = null
			h.target = null
			emit_event("respawn", {"unit": h})
		return
	for i in 3:
		h.cds[i] = maxf(0.0, float(h.cds[i]) - dt)
	if time > 10.0:
		var pg: float = float(balance["passiveGoldPerSec"]) * dt
		h.gold += pg
		h.gold_earned += pg
	h.spell_cd = maxf(0.0, h.spell_cd - dt)
	if h.recall > 0:
		h.recall -= dt
		if h.recall <= 0.0:
			var b: Dictionary = MapLayout.BASES[h.team]
			h.x = b["spawn"][0]
			h.px = h.x
			h.z = b["spawn"][1]
			h.pz = h.z
			h.path = null
			h.goal = null
			h.recall = 0.0
			emit_event("recallDone", {"unit": h})
	h.recompute_stats()
	h.hp = minf(float(h.stats["hp"]), h.hp + float(h.stats["regen"]) * dt)
	h.mana = minf(float(h.stats["mana"]), h.mana + float(h.stats["manaRegen"]) * dt)
	Abilities.passive_tick(self, h, dt)
	if h.ai != null and (not h.is_player or h.auto_pilot):
		h.ai.update(dt)


func update_buffs(u, dt: float) -> void:
	var changed := false
	for b in u.buffs:
		b["t"] = float(b["t"]) + dt
		var tick = b.get("tick", null)
		if tick is Callable:
			var tick_fn: Callable = tick
			var nt: float = b.get("nextTick", 0.0)
			if tick_fn.is_valid() and float(b["t"]) >= nt:
				b["nextTick"] = nt + float(b.get("tickEvery", 0.5))
				tick_fn.call(u)
	var before: int = u.buffs.size()
	var kept: Array = []
	for b in u.buffs:
		if float(b["t"]) < float(b["dur"]):
			kept.append(b)
	u.buffs = kept
	if u.buffs.size() != before:
		changed = true
	for s in u.shields:
		s["t"] = float(s["t"]) - dt
	var sk: Array = []
	for s in u.shields:
		if float(s["t"]) > 0.0 and float(s["amount"]) > 0.0:
			sk.append(s)
	u.shields = sk
	if (changed or u.stats_dirty) and u.kind != "hero":
		u.recompute_stats()
	if u.is_airborne():
		u.y = maxf(u.y, 0.0) + (1.6 - u.y) * minf(1.0, dt * 10.0)
	else:
		u.y = maxf(0.0, u.y - dt * 12.0)
	# taunt forces target
	for b in u.buffs:
		if b.get("taunt", false):
			var tsrc = b.get("src", null)
			if tsrc != null and tsrc.alive:
				u.target = tsrc
			break


func update_combat(u, dt: float) -> void:
	u.atk_cd = maxf(0.0, u.atk_cd - dt)
	u.cast_lock = maxf(0.0, u.cast_lock - dt)
	if u.anim_attack > 0.0:
		u.anim_attack += dt
	if u.anim_cast > 0.0:
		u.anim_cast += dt
	if u.is_stunned():
		u.windup = 0.0
		return
	if u.windup > 0.0:
		u.windup -= dt
		if u.windup <= 0.0:
			resolve_attack(u, u.wind_target)
		return
	var t = u.target
	if t == null:
		return
	if not can_target(u, t) and not (u.team == TEAM_NEUTRAL and t.alive):
		u.target = null
		return
	var rng: float = float(u.stats["range"]) + u.radius + t.radius
	var d := Util.dist(u.x, u.z, t.x, t.z)
	if d <= rng:
		u.face = Util.angle_of(t.x - u.x, t.z - u.z)
		if u.atk_cd <= 0.0 and u.cast_lock <= 0.0 and u.dash == null:
			var interval: float = 1.0 / float(u.stats["as"])
			u.atk_cd = interval
			u.windup = minf(0.3, interval * 0.3)
			u.wind_target = t
			u.anim_attack = 0.0001
			u.attack_seq += 1
			if u.kind == "hero" and u.recall > 0:
				u.recall = 0.0


func resolve_attack(u, t) -> void:
	if t == null or not t.alive or not u.alive:
		return
	var dmg: float = u.stats["atk"]
	var crit := false
	if u.kind == "hero" and randf() < float(u.stats["crit"]):
		dmg *= 1.75
		crit = true
	if u.kind == "tower" or u.kind == "nexus":
		if t.kind == "hero":
			u.ramp = minf(u.ramp + float(balance["tower"]["rampPerShot"]), 1.5) if u.last_shot == t else 0.0
			dmg *= 1.0 + u.ramp
		elif t.kind == "minion":
			dmg = float(t.stats["hp"]) * (0.22 if t.minion_type == "siege" else 0.45)
		u.last_shot = t
	if u.kind == "minion" and t.kind == "hero":
		dmg *= 0.75
	if u.kind == "minion" and t.kind == "tower":
		dmg *= 2.2 if u.minion_type == "siege" else 1.1
	var final_dmg := dmg
	var apply := func() -> void:
		if not t.alive:
			return
		var extra: Dictionary
		if u.kind == "hero":
			extra = Abilities.on_basic_attack_hit(self, u, t, final_dmg)
		else:
			extra = {"dmg": final_dmg, "dtype": u.dtype}
		damage(u, t, extra["dmg"], extra.get("dtype", "phys"), {"attack": true, "crit": crit})
		var after = extra.get("after", null)
		if after is Callable:
			var after_fn: Callable = after
			if after_fn.is_valid():
				after_fn.call()
	if u.melee:
		apply.call()
		var hc: String = u.def["colors"]["accent"] if u.kind == "hero" else "#ffffff"
		vfx("hit", {"x": t.x, "z": t.z, "color": hc, "small": u.kind != "hero"})
	else:
		var spd := 28.0 if (u.kind == "tower" or u.kind == "nexus") else 24.0
		var py := 5.0 if u.kind == "tower" else (6.0 if u.kind == "nexus" else 1.3)
		var pcol: String
		if u.kind == "hero":
			pcol = u.def["colors"]["accent"]
		else:
			pcol = "#5ab4ff" if u.team == 0 else "#ff5a5a"
		var vis: String = u.projectile if u.projectile != "" else "bolt"
		var on_hit_fn := func(_hu, _hp) -> void:
			apply.call()
		var p = ProjectileScript.new().setup({"x": u.x, "z": u.z, "y": py, "homing": t, "speed": spd, "team": u.team, "src": u,
			"visual": vis, "color": pcol, "onHit": on_hit_fn})
		projectiles.append(p)
	emit_event("attack", {"unit": u, "target": t})


func update_movement(u, dt: float) -> void:
	if u.is_static:
		return
	if u.dash != null:
		var d: Dictionary = u.dash
		var step := minf(float(d["speed"]) * dt, float(d["remaining"]))
		var nx: float = u.x + float(d["dx"]) * step
		var nz: float = u.z + float(d["dz"]) * step
		if not d.get("ignoreWalls", false) and nav.is_blocked(nx, nz):
			end_dash(u)
			return
		u.x = nx
		u.z = nz
		d["remaining"] = float(d["remaining"]) - step
		u.face = Util.angle_of(d["dx"], d["dz"])
		var on_step = d.get("onStep", null)
		if on_step is Callable:
			var step_fn: Callable = on_step
			if step_fn.is_valid():
				step_fn.call(u)
		if float(d["remaining"]) <= 0.01:
			end_dash(u)
		u.moving = true
		return
	u.moving = false
	if u.is_rooted() or u.cast_lock > 0.0 or u.windup > 0.0:
		return
	if u.kind == "hero" and u.recall > 0:
		return
	# chase target if out of range
	var tx := 0.0
	var tz := 0.0
	var has_t := false
	var t = u.target
	if t != null and t.alive:
		var rng: float = float(u.stats["range"]) + u.radius + t.radius
		var d := Util.dist(u.x, u.z, t.x, t.z)
		if d > rng * 0.95:
			if u.kind == "hero" or u.kind == "monster":
				if u.chase_repath == 0.0 or time > u.chase_repath:
					move_to(u, t.x, t.z)
					u.chase_repath = time + 0.4
			else:
				tx = t.x
				tz = t.z
				has_t = true
		else:
			u.path = null
			return
	if not has_t and u.path != null and not u.path.is_empty():
		var wpt: Dictionary = u.path[0]
		if Util.dist(u.x, u.z, wpt["x"], wpt["z"]) < 0.35:
			u.path.pop_front()
			if u.path.is_empty():
				u.goal = null
				return
		tx = u.path[0]["x"]
		tz = u.path[0]["z"]
		has_t = true
	if not has_t and u.move_dir != null:
		tx = u.x + u.move_dir["x"] * 3.0
		tz = u.z + u.move_dir["z"] * 3.0
		has_t = true
	if not has_t:
		return
	var dx: float = tx - u.x
	var dz: float = tz - u.z
	var L := sqrt(dx * dx + dz * dz)
	if L < 0.01:
		return
	var sp := minf(L, float(u.stats["ms"]) * u.slow_mult() * dt)
	var nx: float = u.x + (dx / L) * sp
	var nz: float = u.z + (dz / L) * sp
	var fx := dx / L
	var fz := dz / L
	if nav.is_blocked(nx, nz):
		# steer around: try rotated directions, prefer remembered side
		var moved := false
		var side: float = u.avoid_side if u.avoid_side != 0.0 else 1.0
		for a in [0.7 * side, -0.7 * side, 1.4 * side, -1.4 * side, 2.0 * side]:
			var c := cos(a)
			var s := sin(a)
			var rx := fx * c - fz * s
			var rz := fx * s + fz * c
			var tx2: float = u.x + rx * sp
			var tz2: float = u.z + rz * sp
			if not nav.is_blocked(tx2, tz2):
				nx = tx2
				nz = tz2
				fx = rx
				fz = rz
				moved = true
				u.avoid_side = Util.sign_f(a)
				break
		if not moved:
			u.stuck_t += dt
			if u.stuck_t > 0.5:
				u.stuck_t = 0.0
				if u.goal != null:
					u.path = nav.find_path(u.x, u.z, u.goal["x"], u.goal["z"])
				var p: Array = nav.nearest_open(nav.to_cell(u.x), nav.to_cell(u.z))
				u.x = nav.to_world(p[0])
				u.z = nav.to_world(p[1])
			return
	u.stuck_t = 0.0
	u.x = nx
	u.z = nz
	u.face = Util.angle_of(fx, fz)
	u.moving = true


func end_dash(u) -> void:
	var d = u.dash
	u.dash = null
	if d != null:
		var on_end = d.get("onEnd", null)
		if on_end is Callable:
			var end_fn: Callable = on_end
			if end_fn.is_valid():
				end_fn.call(u)


func separate() -> void:
	# soft collision using spatial hash
	var cell := 4.0
	var grid: Dictionary = {}
	var movers: Array = []
	for u in units:
		if not u.alive:
			continue
		var key: int = int(u.x / cell) * 1000 + int(u.z / cell)
		if not grid.has(key):
			grid[key] = []
		grid[key].append(u)
		if not u.is_static:
			movers.append(u)
	for u in movers:
		if u.dash != null:
			continue
		var cx: int = int(u.x / cell)
		var cz: int = int(u.z / cell)
		for i in range(-1, 2):
			for j in range(-1, 2):
				var arr = grid.get((cx + i) * 1000 + (cz + j), null)
				if arr == null:
					continue
				for o in arr:
					if o == u:
						continue
					var r: float = (u.radius + o.radius) * (1.0 if o.is_static else 0.8)
					var dx: float = u.x - o.x
					var dz: float = u.z - o.z
					var d2 := dx * dx + dz * dz
					if d2 >= r * r or d2 < 1e-6:
						continue
					var d := sqrt(d2)
					var push: float = (r - d) * (1.0 if o.is_static else 0.35)
					var nx: float = u.x + (dx / d) * push
					var nz: float = u.z + (dz / d) * push
					if not nav.is_blocked(nx, nz):
						u.x = nx
						u.z = nz


func update_projectiles(dt: float) -> void:
	for p in projectiles:
		if not p.alive:
			continue
		p.px = p.x
		p.pz = p.z
		if p.homing != null:
			var t = p.homing
			if not t.alive:
				p.alive = false
				continue
			var hdx: float = t.x - p.x
			var hdz: float = t.z - p.z
			var d := sqrt(hdx * hdx + hdz * hdz)
			var hstep: float = p.speed * dt
			if d <= hstep + t.radius * 0.5:
				p.alive = false
				if p.on_hit.is_valid():
					p.on_hit.call(t, p)
				continue
			p.x += (hdx / d) * hstep
			p.z += (hdz / d) * hstep
			p.dx = hdx / d
			p.dz = hdz / d
			p.has_dir = true
			continue
		var step: float = p.speed * dt
		p.x += p.dx * step
		p.z += p.dz * step
		p.traveled += step
		# collision against enemies
		for u in units:
			if not u.alive or u.team == p.team or p.hit.has(u.id):
				continue
			if p.heroes_only and u.kind != "hero":
				continue
			if u.kind == "tower" or u.kind == "nexus":
				continue
			if u.is_untargetable() or (u.kind == "hero" and u.respawn_timer > 0):
				continue
			var rr: float = p.width + u.radius
			if Util.dist2(p.x, p.z, u.x, u.z) < rr * rr:
				p.hit[u.id] = true
				if p.on_hit.is_valid():
					p.on_hit.call(u, p)
				if not p.pierce:
					p.alive = false
					break
		if p.alive and p.traveled >= p.max_range:
			p.alive = false
			if p.on_expire.is_valid():
				p.on_expire.call(p)


func update_fountains(dt: float) -> void:
	var F: Dictionary = balance["fountain"]
	for b in MapLayout.BASES:
		for h in heroes:
			if not h.alive:
				continue
			var d := Util.dist(h.x, h.z, b["fountain"][0], b["fountain"][1])
			if d > float(F["radius"]):
				continue
			if h.team == b["team"]:
				h.hp = minf(float(h.stats["hp"]), h.hp + float(h.stats["hp"]) * float(F["healPerSec"]) * dt)
				h.mana = minf(float(h.stats["mana"]), h.mana + float(h.stats["mana"]) * float(F["healPerSec"]) * dt)
			else:
				damage(null, h, float(F["laserDps"]) * dt, "true")
				if randf() < dt * 4.0:
					vfx("laser", {"x": b["fountain"][0], "z": b["fountain"][1], "tx": h.x, "tz": h.z,
						"color": "#5ab4ff" if b["team"] == 0 else "#ff5a5a"})


# Convenience for UI
func team_heroes(team: int) -> Array:
	var out: Array = []
	for h in heroes:
		if h.team == team:
			out.append(h)
	return out


## Surrender / forced end used by the HUD.
func force_end(win_team: int) -> void:
	over = true
	winner = win_team
	emit_event("gameOver", {"winner": winner})
