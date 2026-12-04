extends Node
## Player input (mirrors web/src/input/controls.js): virtual joystick +
## drag-to-aim skill buttons (touch, also from the mouse through
## "emulate touch from mouse"), plus WASD / QER / Space / F / B keyboard and
## mouse (right-click walk, left-click target, hold Q/E/R to aim at cursor).

const Util = preload("res://scripts/core/util.gd")
const Abilities = preload("res://scripts/core/abilities.gd")

const JOY_R := 60.0
const AIM_DRAG := 110.0

var game = null
var view = null
var hud = null
var enabled := true
var joy := {"active": false, "index": -1, "origin": Vector2.ZERO, "vec": Vector2.ZERO}
var aiming = null  # {idx, index, center, delta, mode:"touch"|"key", moved, over_cancel}
var attack_index: int = -1  # touch index holding the attack button
var attack_key := false
var move_vec = null  # Vector2 or null
var mouse_pos := Vector2.ZERO
var mouse_inside := false


func setup(p_game, p_view, p_hud) -> void:
	game = p_game
	view = p_view
	hud = p_hud


func hero():
	return game.player


func _input(event: InputEvent) -> void:
	if not enabled or game == null:
		return
	if event is InputEventKey:
		_on_key(event)
		return
	if event is InputEventMouseMotion:
		mouse_pos = event.position
		mouse_inside = true
	if hud.is_blocking():
		return
	if event is InputEventScreenTouch:
		if event.pressed:
			if _touch_down(event.index, event.position):
				get_viewport().set_input_as_handled()
		else:
			_touch_up(event.index, event.position, event.is_canceled())
	elif event is InputEventScreenDrag:
		_touch_move(event.index, event.position)
	elif event is InputEventMouseButton and event.pressed:
		if hud.point_on_ui(event.position) or hud.joy_zone_rect().has_point(event.position):
			return
		var p: Vector2 = view.screen_to_ground(event.position)
		if event.button_index == MOUSE_BUTTON_RIGHT:
			move_click(p)
		elif event.button_index == MOUSE_BUTTON_LEFT:
			click_target(p)


# ------------------------------------------------------------------ touch
func _rect_of(c: Control) -> Rect2:
	return c.get_global_rect()


func _touch_down(index: int, pos: Vector2) -> bool:
	var h = hero()
	for i in 3:
		if _rect_of(hud.skill_btns[i]).has_point(pos):
			if not h.alive or int(h.skill_lv[i]) <= 0 or aiming != null:
				hud.flash_skill(i)
				return true
			aiming = {"idx": i, "index": index, "center": _rect_of(hud.skill_btns[i]).get_center(), "delta": Vector2.ZERO,
				"mode": "touch", "moved": false, "over_cancel": false}
			hud.skill_btns[i].pressed = true
			hud.show_cancel(true)
			return true
	if _rect_of(hud.attack_btn).has_point(pos):
		attack_index = index
		hud.attack_btn.pressed = true
		do_attack()
		return true
	if _rect_of(hud.spell_btn).has_point(pos):
		cast_spell()
		return true
	if _rect_of(hud.recall_btn).has_point(pos):
		game.start_recall(h)
		return true
	if not joy["active"] and hud.joy_zone_rect().has_point(pos) and not hud.point_on_ui(pos):
		joy = {"active": true, "index": index, "origin": pos, "vec": Vector2.ZERO}
		hud.show_joystick(pos, Vector2.ZERO)
		return true
	return false


func _touch_move(index: int, pos: Vector2) -> void:
	if joy["active"] and index == joy["index"]:
		var d: Vector2 = pos - joy["origin"]
		if d.length() > JOY_R:
			d = d.normalized() * JOY_R
		joy["vec"] = d / JOY_R
		hud.show_joystick(joy["origin"], d)
	if aiming != null and aiming["mode"] == "touch" and index == aiming["index"]:
		aiming["delta"] = pos - aiming["center"]
		if (aiming["delta"] as Vector2).length() > 14.0:
			aiming["moved"] = true
		aiming["over_cancel"] = hud.cancel_rect().has_point(pos)


func _touch_up(index: int, pos: Vector2, canceled: bool) -> void:
	if joy["active"] and index == joy["index"]:
		joy = {"active": false, "index": -1, "origin": Vector2.ZERO, "vec": Vector2.ZERO}
		hud.hide_joystick()
	if index == attack_index:
		attack_index = -1
		hud.attack_btn.pressed = false
	if aiming != null and aiming["mode"] == "touch" and index == aiming["index"]:
		_touch_move(index, pos)
		var a: Dictionary = aiming
		aiming = null
		hud.skill_btns[a["idx"]].pressed = false
		view.show_aim(null, null, Vector2.ZERO)
		hud.show_cancel(false)
		if a["over_cancel"] or canceled:
			return
		cast_from_aim(a)


# ------------------------------------------------------------------ aiming
## Returns {explicit: bool, x, z}
func aim_world(a: Dictionary) -> Dictionary:
	var h = hero()
	var def: Dictionary = h.ability_def(a["idx"])
	if a["mode"] == "key":
		var p: Vector2 = view.screen_to_ground(mouse_pos)
		return {"explicit": true, "x": p.x, "z": p.y}
	if not a["moved"]:
		return {"explicit": false}
	var dlt: Vector2 = a["delta"]
	var L := dlt.length()
	var ratio := minf(1.0, L / AIM_DRAG)
	var rng: float = 0.0 if def["target"] == "self" else float(def["range"])
	# screen up = -z (camera looks north)
	var nx := dlt.x / L
	var nz := dlt.y / L
	var d: float = rng if def["target"] == "direction" else maxf(0.5, ratio * rng)
	return {"explicit": true, "x": h.x + nx * d, "z": h.z + nz * d}


func cast_from_aim(a: Dictionary) -> void:
	var h = hero()
	var def: Dictionary = h.ability_def(a["idx"])
	var w := aim_world(a)
	var aim := {}
	if def["target"] == "unit":
		# pick enemy nearest to aim point (or auto)
		var best = null
		var bd := 1e9
		var px: float = w["x"] if w["explicit"] else h.x
		var pz: float = w["z"] if w["explicit"] else h.z
		for u in game.units:
			if not game.can_target(h, u) or u.kind == "tower" or u.kind == "nexus":
				continue
			if Util.dist(h.x, h.z, u.x, u.z) > float(def["range"]) + 2.0:
				continue
			var d: float = Util.dist(px, pz, u.x, u.z) - (3.0 if u.kind == "hero" else 0.0)
			if d < bd:
				bd = d
				best = u
		if best != null:
			aim["unit"] = best
	elif w["explicit"]:
		aim = {"x": w["x"], "z": w["z"]}
	if not game.try_cast(h, a["idx"], aim):
		hud.flash_skill(a["idx"])


func cast_spell() -> void:
	var h = hero()
	var aim := {}
	if joy["active"] and joy["vec"] != Vector2.ZERO:
		aim = {"dx": joy["vec"].x, "dz": joy["vec"].y}
	elif move_vec != null:
		aim = {"dx": move_vec.x, "dz": move_vec.y}
	elif mouse_inside and DisplayServer.is_touchscreen_available() == false:
		var p: Vector2 = view.screen_to_ground(mouse_pos)
		aim = {"dx": p.x - h.x, "dz": p.y - h.z}
	game.cast_spell(h, aim)


func pick_attack_target():
	var h = hero()
	var R: float = float(h.stats["range"]) + 4.0
	var best = null
	var bs := 1e9
	for u in game.units:
		if not game.can_target(h, u):
			continue
		var d: float = Util.dist(h.x, h.z, u.x, u.z) - u.radius
		if d > R:
			continue
		var s := d
		if u.kind == "hero":
			s -= 6.0 + (1.0 - u.hp_pct()) * 4.0
		elif u.kind == "tower" or u.kind == "nexus":
			s += 2.0
		if s < bs:
			bs = s
			best = u
	return best


func do_attack() -> void:
	var h = hero()
	if not h.alive:
		return
	var cur = h.target
	var t = null
	if cur != null and game.can_target(h, cur) and Util.dist(h.x, h.z, cur.x, cur.z) < float(h.stats["range"]) + 5.0:
		t = cur
	else:
		t = pick_attack_target()
	if t != null:
		h.target = t
		h.path = null
		h.goal = null
		h.move_dir = null
		if h.recall > 0:
			h.recall = 0.0


func move_click(p: Vector2) -> void:
	var h = hero()
	h.target = null
	h.move_dir = null
	game.move_to(h, p.x, p.y)
	view.handle_vfx({"type": "ring", "x": p.x, "z": p.y, "radius": 0.8, "color": "#7affb0", "dur": 0.35})


func click_target(p: Vector2) -> void:
	var h = hero()
	var best = null
	var bd := 2.5
	for u in game.units:
		if not game.can_target(h, u):
			continue
		var d: float = Util.dist(p.x, p.y, u.x, u.z) - u.radius
		if d < bd:
			bd = d
			best = u
	if best != null:
		h.target = best
		h.path = null
		h.goal = null


# ------------------------------------------------------------------ keyboard
func _on_key(e: InputEventKey) -> void:
	var k := e.keycode
	var h = hero()
	var skill_keys := {KEY_Q: 0, KEY_E: 1, KEY_R: 2, KEY_1: 0, KEY_2: 1, KEY_3: 2}
	if skill_keys.has(k):
		var idx: int = skill_keys[k]
		if e.pressed and (e.ctrl_pressed or e.alt_pressed):
			h.level_skill(idx)
			return
		if e.pressed and not e.echo:
			if int(h.skill_lv[idx]) > 0 and not hud.is_blocking():
				aiming = {"idx": idx, "mode": "key", "moved": true, "index": -1}
		elif not e.pressed and aiming != null and aiming["mode"] == "key" and aiming["idx"] == idx:
			var a: Dictionary = aiming
			aiming = null
			view.show_aim(null, null, Vector2.ZERO)
			cast_from_aim(a)
		return
	if not e.pressed:
		if k == KEY_SPACE or k == KEY_J:
			attack_key = false
		return
	if e.echo:
		return
	match k:
		KEY_SPACE, KEY_J:
			attack_key = true
			do_attack()
		KEY_F:
			cast_spell()
		KEY_B:
			game.start_recall(h)
		KEY_P:
			hud.toggle_shop()
		KEY_TAB:
			hud.toggle_score()
		KEY_ESCAPE:
			hud.toggle_pause()
		KEY_Y:
			h.auto_pilot = not h.auto_pilot


# ------------------------------------------------------------------ per frame
func update(_dt: float) -> void:
	var h = hero()
	if not enabled or h == null:
		return
	var m := Vector2.ZERO
	if not hud.is_blocking():
		if Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
			m.y -= 1.0
		if Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
			m.y += 1.0
		if Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
			m.x -= 1.0
		if Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
			m.x += 1.0
	if joy["active"]:
		m += joy["vec"]
	var L := m.length()
	if L > 0.15 and not h.auto_pilot:
		move_vec = m / L
		h.move_dir = {"x": move_vec.x, "z": move_vec.y}
		h.target = null
		h.path = null
		h.goal = null
		if h.recall > 0:
			h.recall = 0.0
	else:
		move_vec = null
		if not h.auto_pilot:
			h.move_dir = null
	var attack_held := attack_key or attack_index >= 0
	if attack_held and move_vec == null and (h.target == null or not game.can_target(h, h.target)):
		do_attack()
	# aim indicator
	if aiming != null:
		var def: Dictionary = h.ability_def(aiming["idx"])
		var w := aim_world(aiming)
		var pt := Vector2.ZERO
		if w["explicit"]:
			pt = Vector2(w["x"], w["z"])
		else:
			var t = Abilities.auto_target(game, h, float(def["range"]) + 2.0)
			if t != null:
				pt = Vector2(t.x, t.z)
			else:
				pt = Vector2(h.x + sin(h.face) * float(def["range"]), h.z + cos(h.face) * float(def["range"]))
		view.show_aim(h, def, pt)
