extends RefCounted
## Core unit entity. Port of Unit in web/src/core/entities.js.
## Pure gameplay state — rendering reads these, never writes.
##
## Buffs are Dictionaries: {id, t, dur, stun, root, slow, taunt, airborne,
## stealth, ccImmune, silence, stats:{...}, src, jungle, enlarge, rynEmpower,
## tick:Callable(u), tickEvery, nextTick}.
## Shields are Dictionaries: {amount, t}.

const TEAM_BLUE := 0
const TEAM_RED := 1
const TEAM_NEUTRAL := 2

const EXTRA_STAT_KEYS := ["crit", "cdr", "lifesteal", "spellvamp", "ppen", "mpen", "reflect", "dr"]
const DERIVED_STAT_KEYS := ["asBonus", "msBonus", "atkMult"]

static var _next_id: int = 1


static func reset_ids() -> void:
	_next_id = 1


static func alloc_id() -> int:
	var id := _next_id
	_next_id += 1
	return id


var id: int = 0
var kind: String = ""  # hero | minion | tower | nexus | monster
var team: int = 0
var x: float = 0.0
var z: float = 0.0
var px: float = 0.0  # previous step position (render interpolation)
var pz: float = 0.0
var y: float = 0.0  # vertical offset (airborne)
var face: float = 0.0
var radius: float = 0.8
var base: Dictionary = {}
var stats: Dictionary = {}
var hp: float = 0.0
var mana: float = 0.0
var alive: bool = true
var buffs: Array = []
var shields: Array = []
var target = null
var atk_cd: float = 0.0
var windup: float = 0.0  # >0 while an attack is winding up
var wind_target = null
var anim_attack: float = 0.0  # render hint: time since last attack began
var anim_cast: float = 0.0
var cast_lock: float = 0.0
var cast_index: int = 0
var moving: bool = false
var dash = null  # Dictionary or null
var is_static: bool = false
var dtype: String = "phys"
var melee: bool = true
var projectile: String = ""
var last_hit_by = null
var last_damaged_at: float = -99.0
var damagers: Dictionary = {}  # heroId -> time (assists)
var invuln: bool = false
var gold_value: float = 0.0
var xp_value: float = 0.0
var death_time: float = 0.0
var stats_dirty: bool = false
var name: String = ""

# movement / pathing state
var goal = null  # {x, z} or null
var path = null  # Array of {x, z} or null
var move_dir = null  # {x, z} or null
var chase_repath: float = 0.0
var avoid_side: float = 0.0
var stuck_t: float = 0.0
var attack_seq: int = 0

# structure state
var lane: String = ""
var tier: int = 0
var ramp: float = 0.0
var last_shot = null

# minion state
var minion_type: String = ""
var lane_path: Array = []
var wp: int = 1
var super_minion: bool = false
var think_t: float = 0.0

# monster state
var monster_type: String = ""
var camp = null  # camp Dictionary
var home_x: float = 0.0
var home_z: float = 0.0
var aggro = null
var resetting: bool = false
var slam_t: float = 6.0

# shared with Hero (declared here so untyped code can query any unit)
var ai = null
var respawn_timer: float = 0.0
var recall: float = 0.0
var is_player: bool = false
var hero_id: String = ""
var last_attack_on_hero: float = -9.0


## o: {kind, team, x, z, face?, radius?, base:{...}, static?, dtype?, melee?, projectile?, gold?, xp?}
## (Constructor args are passed through setup() instead of _init so subclasses
## never have to reason about implicit parent-constructor calls.)
func setup(o: Dictionary):
	id = alloc_id()
	kind = o.get("kind", "")
	team = int(o.get("team", 0))
	x = float(o.get("x", 0.0))
	z = float(o.get("z", 0.0))
	px = x
	pz = z
	face = float(o.get("face", 0.0))
	radius = float(o.get("radius", 0.8))
	base = {"hp": 1000.0, "mana": 0.0, "atk": 50.0, "mp": 0.0, "armor": 0.0, "mdef": 0.0, "as": 1.0, "range": 2.0, "ms": 5.0, "regen": 0.0, "manaRegen": 0.0}
	var ob: Dictionary = o.get("base", {})
	for k in ob:
		base[k] = float(ob[k])
	stats = base.duplicate()
	for k in EXTRA_STAT_KEYS:
		stats[k] = 0.0
	hp = stats["hp"]
	mana = stats["mana"]
	is_static = bool(o.get("static", false))
	dtype = o.get("dtype", "phys")
	melee = bool(o.get("melee", true))
	var pr = o.get("projectile", "")
	projectile = pr if pr is String else ""
	gold_value = float(o.get("gold", 0.0))
	xp_value = float(o.get("xp", 0.0))
	return self


func hp_pct() -> float:
	return hp / float(stats["hp"])


func has_flag(f: String) -> bool:
	for b in buffs:
		if b.get(f, false):
			return true
	return false


func is_stunned() -> bool:
	return has_flag("stun")


func is_rooted() -> bool:
	return has_flag("root") or is_stunned()


func is_silenced() -> bool:
	return has_flag("silence") or is_stunned()


func is_untargetable() -> bool:
	return has_flag("stealth")


func is_cc_immune() -> bool:
	return has_flag("ccImmune")


func is_airborne() -> bool:
	return has_flag("airborne")


func slow_mult() -> float:
	var s := 0.0
	for b in buffs:
		var v = b.get("slow", 0.0)
		if v and float(v) > s:
			s = float(v)
	return 1.0 - s


static func _is_cc(b: Dictionary) -> bool:
	return bool(b.get("stun", false)) or bool(b.get("root", false)) or float(b.get("slow", 0.0)) > 0.0 \
		or bool(b.get("taunt", false)) or bool(b.get("airborne", false))


## Returns the live buff Dictionary (or null when blocked by CC immunity).
func add_buff(b: Dictionary):
	if _is_cc(b) and is_cc_immune():
		return null
	if b.has("id"):
		for ex in buffs:
			if ex.get("id", null) == b["id"]:
				ex.merge(b, true)
				ex["t"] = 0.0
				return ex
	var buff: Dictionary = {"t": 0.0, "dur": 1.0}
	buff.merge(b, true)
	buffs.append(buff)
	stats_dirty = true
	return buff


func find_buff(bid: String):
	for b in buffs:
		if b.get("id", null) == bid:
			return b
	return null


func remove_buff(bid: String) -> void:
	var keep: Array = []
	for b in buffs:
		if b.get("id", null) != bid:
			keep.append(b)
	buffs = keep
	stats_dirty = true


func cleanse() -> void:
	var keep: Array = []
	for b in buffs:
		if not (_is_cc(b) or bool(b.get("silence", false))):
			keep.append(b)
	buffs = keep


func add_shield(amount: float, dur: float) -> void:
	shields.append({"amount": amount, "t": dur})


func shield_total() -> float:
	var s := 0.0
	for sh in shields:
		s += float(sh["amount"])
	return s


## base + growth + items + buffs
func recompute_stats() -> void:
	var s: Dictionary = base.duplicate()
	for k in EXTRA_STAT_KEYS:
		s[k] = 0.0
	for k in DERIVED_STAT_KEYS:
		s[k] = 0.0
	apply_extra_stats(s)
	for b in buffs:
		var bs = b.get("stats", null)
		if bs == null:
			continue
		for k in bs:
			s[k] = float(s.get(k, 0.0)) + float(bs[k])
	s["atk"] = s["atk"] * (1.0 + s["atkMult"])
	s["as"] = s["as"] * (1.0 + s["asBonus"])
	s["as"] = clampf(s["as"], 0.2, 2.8)
	s["ms"] = s["ms"] * (1.0 + s["msBonus"])
	s["cdr"] = clampf(s["cdr"], 0.0, 0.45)
	s["crit"] = clampf(s["crit"], 0.0, 1.0)
	var hp_ratio: float = hp / maxf(1.0, stats["hp"])
	var old_max: float = stats["hp"]
	stats = s
	if old_max != s["hp"] and alive:
		hp = clampf(hp_ratio * s["hp"], 1.0, s["hp"])
	mana = minf(mana, s["mana"])
	stats_dirty = false


## Overridden by Hero.
func apply_extra_stats(_s: Dictionary) -> void:
	pass


## Breaks reference cycles so RefCounted objects can be freed after a match.
func clear_refs() -> void:
	target = null
	wind_target = null
	last_hit_by = null
	last_shot = null
	aggro = null
	dash = null
	camp = null
	ai = null
	buffs = []
	shields = []
	damagers = {}
