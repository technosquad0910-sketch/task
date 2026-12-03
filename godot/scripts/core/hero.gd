extends "res://scripts/core/unit.gd"
## Hero entity. Port of Hero in web/src/core/entities.js.

const UtilH = preload("res://scripts/core/util.gd")

var def: Dictionary = {}
var role: String = ""
var level: int = 1
var xp: float = 0.0
var gold: float = 0.0
var gold_earned: float = 0.0
var items: Array = []
var skill_lv: Array = [0, 0, 0]
var skill_points: int = 1
var cds: Array = [0.0, 0.0, 0.0]
var cd_max: Array = [1.0, 1.0, 1.0]
var spell_cd: float = 0.0
var battle_spell: String = "flash"
var kills: int = 0
var deaths: int = 0
var assists: int = 0
var cs: int = 0
var dmg_dealt: float = 0.0
var streak: int = 0
var passive: Dictionary = {"stacks": 0, "counter": 0, "ready": false, "noDmgTime": 0.0, "acc": 0.0}
var game = null  # LoeGame (untyped to avoid a preload cycle)
var slot: int = 0
var auto_pilot: bool = false
var auto_skill: bool = false


func setup_hero(hero_def: Dictionary, p_team: int, p_x: float, p_z: float, p_game):
	var st: Dictionary = hero_def["stats"]
	setup({
		"kind": "hero", "team": p_team, "x": p_x, "z": p_z, "radius": 0.85,
		"melee": hero_def.get("melee", true), "dtype": hero_def.get("dtype", "phys"),
		"projectile": hero_def.get("projectile", ""),
		"base": {"hp": st["hp"], "mana": st["mana"], "atk": st["atk"], "mp": st["mp"], "armor": st["armor"],
			"mdef": st["mdef"], "as": st["as"], "range": st["range"], "ms": st["ms"], "regen": st["regen"], "manaRegen": st["manaRegen"]},
	})
	def = hero_def
	hero_id = hero_def["id"]
	name = hero_def["name"]
	role = hero_def["role"]
	game = p_game
	gold = float(game.balance["startGold"])
	gold_earned = gold
	recompute_stats()
	hp = stats["hp"]
	mana = stats["mana"]
	return self


func apply_extra_stats(s: Dictionary) -> void:
	var st: Dictionary = def["stats"]
	var L := float(level - 1)
	s["hp"] = st["hp"] + st["hpGrow"] * L
	s["mana"] = st["mana"] + st["manaGrow"] * L
	s["atk"] = st["atk"] + st["atkGrow"] * L
	s["armor"] = st["armor"] + st["armorGrow"] * L
	s["mdef"] = st["mdef"] + st["mdefGrow"] * L
	s["as"] = st["as"] + st["asGrow"] * L
	s["regen"] = st["regen"] + L * 0.6
	s["manaRegen"] = st["manaRegen"] + L * 0.3
	var ms_flat := 0.0
	var as_b := 0.0
	for item_id in items:
		var it: Dictionary = game.items_by_id[item_id]
		var ist: Dictionary = it["stats"]
		for k in ist:
			if k == "ms":
				ms_flat += float(ist[k])
			elif k == "as":
				as_b += float(ist[k])
			else:
				s[k] = float(s.get(k, 0.0)) + float(ist[k])
	s["ms"] = st["ms"] + ms_flat
	s["asBonus"] = as_b
	# Thorne passive: Iron Skin
	if hero_id == "thorne" and not stats.is_empty():
		var miss := floori((1.0 - hp / float(stats["hp"])) * 10.0)
		s["armor"] = s["armor"] + miss * 4
		s["mdef"] = s["mdef"] + miss * 4


func ability_def(i: int) -> Dictionary:
	return def["abilities"][i]


func max_skill_level(i: int) -> int:
	return 3 if i == 2 else 5


func can_level_skill(i: int) -> bool:
	if skill_points <= 0:
		return false
	var lv: int = skill_lv[i]
	if lv >= max_skill_level(i):
		return false
	if i == 2:
		var req: int = int(game.balance["ultLevels"][lv])
		return level >= req
	# basic skills: level cap ~ ceil(level/2)
	return lv < ceili(level / 2.0)


func level_skill(i: int) -> bool:
	if not can_level_skill(i):
		return false
	skill_lv[i] = int(skill_lv[i]) + 1
	skill_points -= 1
	game.emit_event("skillUp", {"unit": self, "index": i})
	return true


func mana_cost(i: int) -> float:
	return UtilH.level_value(ability_def(i)["mana"], int(skill_lv[i]))


func clear_refs() -> void:
	super.clear_refs()
	game = null
