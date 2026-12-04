extends SceneTree
## Headless self-test for the GDScript core port.
##   godot --headless --path godot --script res://tests/headless_sim.gd
##   godot --headless --path godot --script res://tests/headless_sim.gd -- --minutes=40 --difficulty=normal --seed=7
## 1) checks the seeded map / nav grid against reference values produced by the
##    JavaScript core (web/src/core/map.js), proving mulberry32 + obstacle
##    generation + A* are bit-compatible;
## 2) runs a full 5v5 AI-vs-AI match (player on auto-pilot) for up to N game
##    minutes, printing progress every 2 game-minutes.
## Exit code 0 = map checks passed AND a winner was reached.

const GameScript = preload("res://scripts/core/game.gd")
const Util = preload("res://scripts/core/util.gd")
const MapLayout = preload("res://scripts/core/map_layout.gd")
const NavGrid = preload("res://scripts/core/nav_grid.gd")

# Reference values from the JS implementation (node, see README_GODOT.md).
const REF_RNG := [0.184411832597, 0.189989251317, 0.810471992241]
const REF_OBS_COUNT := 800
const REF_ROCKS := 106
const REF_SUM_R := 1387.818101
const REF_BLOCKED := 3177
const REF_PATH2 := [[-11.0, 51.0], [11.0, 57.0], [30.0, 56.0]]


func _initialize() -> void:
	var args := {}
	for a in OS.get_cmdline_user_args():
		var kv := a.trim_prefix("--").split("=")
		if kv.size() == 2:
			args[kv[0]] = kv[1]
	var max_min := float(args.get("minutes", "40"))
	var difficulty: String = args.get("difficulty", "normal")
	if args.has("seed"):
		seed(int(args["seed"]))
	else:
		randomize()

	var ok_map := _check_map()
	var ok_match := _run_match(max_min, difficulty)
	print("SELFTEST map=%s match=%s" % ["PASS" if ok_map else "FAIL", "PASS" if ok_match else "FAIL"])
	quit(0 if (ok_map and ok_match) else 1)


func _check_map() -> bool:
	var ok := true
	var r = Util.mulberry32(MapLayout.SEED)
	for i in 3:
		var v: float = r.next()
		if absf(v - REF_RNG[i]) > 1e-11:
			push_error("rng[%d] = %.12f expected %.12f" % [i, v, REF_RNG[i]])
			ok = false
	var obs := MapLayout.build_obstacles()
	var rocks := 0
	var sum_r := 0.0
	for o in obs:
		sum_r += float(o["r"])
		if o["type"] == "rock":
			rocks += 1
	print("map: obstacles=%d rocks=%d sumR=%.6f" % [obs.size(), rocks, sum_r])
	if obs.size() != REF_OBS_COUNT or rocks != REF_ROCKS or absf(sum_r - REF_SUM_R) > 1e-4:
		push_error("obstacle layout differs from JS reference (%d/%d rocks %d/%d sumR %.6f/%.6f)" % [obs.size(), REF_OBS_COUNT, rocks, REF_ROCKS, sum_r, REF_SUM_R])
		ok = false
	var statics: Array = []
	for t in MapLayout.tower_layout():
		statics.append({"x": t["x"], "z": t["z"], "r": 1.6})
	for b in MapLayout.BASES:
		statics.append({"x": b["nexus"][0], "z": b["nexus"][1], "r": 3.2})
	var nav = NavGrid.new(obs, statics)
	var blocked := 0
	for v in nav.blocked:
		blocked += v
	print("nav: n=%d blocked=%d" % [nav.n, blocked])
	if nav.n != 114 or blocked != REF_BLOCKED:
		push_error("nav grid differs from JS reference (blocked %d expected %d)" % [blocked, REF_BLOCKED])
		ok = false
	var p: Array = nav.find_path(-62, 8, 30, 56)
	var ps := ""
	for q in p:
		ps += "(%.2f,%.2f) " % [q["x"], q["z"]]
	print("nav: path(-62,8 -> 30,56) = ", ps)
	if p.size() != REF_PATH2.size():
		push_error("path length %d expected %d" % [p.size(), REF_PATH2.size()])
		ok = false
	else:
		for i in p.size():
			if absf(float(p[i]["x"]) - REF_PATH2[i][0]) > 1e-6 or absf(float(p[i]["z"]) - REF_PATH2[i][1]) > 1e-6:
				push_error("path point %d differs" % i)
				ok = false
	return ok


func _run_match(max_min: float, difficulty: String) -> bool:
	var data: Dictionary = GameScript.load_data()
	if data["heroes"].is_empty() or data["items"].is_empty() or data["balance"].is_empty():
		push_error("data files missing; run tools/sync_godot_assets.sh")
		return false
	var ids: Array = []
	for hd in data["heroes"]["heroes"]:
		ids.append(hd["id"])
	ids.shuffle()
	var blue := ids.slice(0, 5)
	var red := ids.slice(5, 10)
	var g = GameScript.new({"heroes_data": data["heroes"], "items_data": data["items"], "balance": data["balance"],
		"blue": blue, "red": red, "player": blue[0], "difficulty": difficulty, "spell": "flash"})
	g.player.auto_pilot = true
	g.player.auto_skill = true
	var counters := {"kills": 0, "towers": 0, "casts": 0}
	g.on("heroKill", func(_e: Dictionary) -> void: counters["kills"] += 1)
	g.on("death", func(e: Dictionary) -> void:
		if e["unit"].kind == "tower":
			counters["towers"] += 1
	)
	g.on("cast", func(_e: Dictionary) -> void: counters["casts"] += 1)
	print("blue ", ", ".join(PackedStringArray(blue)), " | red ", ", ".join(PackedStringArray(red)))
	var t0 := Time.get_ticks_msec()
	var max_t := max_min * 60.0
	var last_log := 0.0
	while not g.over and g.time < max_t:
		g.update(GameScript.STEP)
		if g.time - last_log > 120.0:
			last_log = g.time
			var tw := [0, 0]
			for t in g.towers:
				if t.alive:
					tw[t.team] += 1
			var lv := PackedStringArray()
			var it := ""
			for h in g.heroes:
				lv.append(str(h.level))
				it += str(h.items.size())
			print("t=%.1fm units=%d kills=%d,%d towers(b/r)=%d,%d lv=%s items=%s casts=%d wall=%.1fs" % [g.time / 60.0, g.units.size(),
				g.kills[0], g.kills[1], tw[0], tw[1], ",".join(lv), it, counters["casts"], (Time.get_ticks_msec() - t0) / 1000.0])
	print("RESULT over=%s winner=%d time=%.1fmin kills=%d,%d towersDown=%d wall=%.1fs" % [str(g.over), g.winner, g.time / 60.0,
		g.kills[0], g.kills[1], counters["towers"], (Time.get_ticks_msec() - t0) / 1000.0])
	for h in g.heroes:
		print("%d %-7s L%d %d/%d/%d cs %d items %d gold %d" % [h.team, h.hero_id, h.level, h.kills, h.deaths, h.assists, h.cs, h.items.size(), int(h.gold_earned)])
	var ok: bool = g.over and g.winner >= 0
	g.dispose()
	return ok
