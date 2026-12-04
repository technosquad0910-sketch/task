extends CanvasLayer
## In-match HUD (Control based, spirit of web/src/ui/hud.js): score/time bar,
## minimap (_draw), hero hp/mana/xp, gold + shop (buy/sell), skill buttons with
## cooldown overlay + level-up buttons, attack/spell/recall buttons, virtual
## joystick, kill feed, announcements, respawn timer, scoreboard, pause menu,
## victory/defeat screen.
##
## Touch on the skill pad / joystick is processed by PlayerController._input
## (it asks this HUD for the button rects), so those widgets ignore the mouse.

const MapLayout = preload("res://scripts/core/map_layout.gd")

signal surrender_requested
signal pause_changed(on: bool)
signal play_again
signal main_menu

var game = null
var view = null
var audio = null
var root: Control

var lbl_kb: Label
var lbl_kr: Label
var lbl_clock: Label
var lbl_kda: Label
var minimap: Minimap
var bar_hp: ProgressBar
var bar_mp: ProgressBar
var bar_xp: ProgressBar
var lbl_hp: Label
var lbl_mp: Label
var lbl_lv: Label
var lbl_buffs: Label
var lbl_items: Label
var btn_gold: Button
var btn_quick: Button
var btn_auto: Button
var skill_btns: Array = []  # SkillButton (index 0..2)
var skill_up: Array = []  # Button
var attack_btn: SkillButton
var spell_btn: SkillButton
var recall_btn: SkillButton
var joystick: Joystick
var cancel_zone: Label
var feed: VBoxContainer
var announce_lbl: Label
var respawn_lbl: Label
var recall_bar: ProgressBar
var shop_panel: PanelContainer
var shop_grid: GridContainer
var shop_detail: Label
var shop_buy: Button
var shop_inv: HBoxContainer
var shop_gold: Label
var shop_cat: String = "Recommended"
var sel_item: String = ""
var score_panel: PanelContainer
var score_text: RichTextLabel
var pause_panel: PanelContainer
var result_panel: PanelContainer
var paused: bool = false
var _mini_t: float = 0.0
var _score_t: float = 0.0
var _ann_tween: Tween


# ======================================================================= widgets
class Minimap:
	extends Control
	var hud = null
	var dragging := false
	const MapL = preload("res://scripts/core/map_layout.gd")

	func _p(v: float) -> float:
		return (v + MapL.BOUND + 6.0) / ((MapL.BOUND + 6.0) * 2.0) * size.x

	func _draw() -> void:
		if hud == null or hud.game == null:
			return
		var g = hud.game
		var s: float = size.x / ((MapL.BOUND + 6.0) * 2.0)
		draw_rect(Rect2(Vector2.ZERO, size), Color.html("#2f5a2a"))
		for o in g.obstacles:
			draw_circle(Vector2(_p(o["x"]), _p(o["z"])), maxf(1.0, float(o["r"]) * s), Color.html("#5a5a50") if o["type"] == "rock" else Color.html("#1f4420"))
		draw_line(Vector2(_p(-104), _p(-104)), Vector2(_p(104), _p(104)), Color.html("#3a8acc"), 9.0 * s)
		for k in MapL.LANE_NAMES:
			var pts: Array = MapL.LANES[k]
			for i in range(pts.size() - 1):
				draw_line(Vector2(_p(pts[i][0]), _p(pts[i][1])), Vector2(_p(pts[i + 1][0]), _p(pts[i + 1][1])), Color.html("#b8955a"), 7.0 * s)
		for b in MapL.BASES:
			draw_circle(Vector2(_p(b["nexus"][0]), _p(b["nexus"][1])), 22.0 * s, Color(0.24, 0.55, 1.0, 0.45) if b["team"] == 0 else Color(1.0, 0.27, 0.27, 0.45))
		var me = g.player
		for u in g.units:
			if not u.alive:
				continue
			var p := Vector2(_p(u.x), _p(u.z))
			var c := Color.html("#5ab4ff") if u.team == 0 else (Color.html("#ff5a5a") if u.team == 1 else Color.html("#ffd24a"))
			match String(u.kind):
				"minion":
					draw_rect(Rect2(p - Vector2(1.5, 1.5), Vector2(3, 3)), c)
				"tower", "nexus":
					var hs := 6.0 if u.kind == "nexus" else 4.0
					draw_rect(Rect2(p - Vector2(hs, hs), Vector2(hs * 2, hs * 2)), c)
					draw_rect(Rect2(p - Vector2(hs, hs), Vector2(hs * 2, hs * 2)), Color.BLACK, false, 1.0)
				"monster":
					draw_circle(p, 5.0 if (u.monster_type == "wyrm" or u.monster_type == "golem") else 3.0, c)
		for u in g.heroes:
			if not u.alive or (u.team != me.team and u.is_untargetable()):
				continue
			var p := Vector2(_p(u.x), _p(u.z))
			draw_circle(p, 6.0, Color.html("#2a7aff") if u.team == 0 else Color.html("#ff3030"))
			draw_arc(p, 6.0, 0.0, TAU, 16, Color.html("#7affb0") if u == me else Color.WHITE, 2.5 if u == me else 1.5)
		if hud.view != null:
			var f: Vector3 = hud.view.focus
			draw_rect(Rect2(Vector2(_p(f.x - 22.0), _p(f.z - 16.0)), Vector2(44.0 * s, 28.0 * s)), Color(1, 1, 1, 0.6), false, 1.0)

	func _gui_input(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			dragging = event.pressed
			if dragging:
				_move(event.position)
			elif hud.view != null:
				hud.view.cam_free = null
			accept_event()
		elif event is InputEventMouseMotion and dragging:
			_move(event.position)
			accept_event()

	func _move(pos: Vector2) -> void:
		var x := pos.x / size.x * 2.0 - 1.0
		var z := pos.y / size.y * 2.0 - 1.0
		if hud.view != null:
			hud.view.cam_free = Vector2(x * (MapL.BOUND + 6.0), z * (MapL.BOUND + 6.0))


class SkillButton:
	extends Control
	var icon: Texture2D = null
	var letter: String = "?"
	var base_color := Color(0.25, 0.3, 0.4)
	var cd: float = 0.0
	var cd_max: float = 1.0
	var locked := false
	var no_mana := false
	var levels: int = 0
	var max_levels: int = 0
	var deny_t: float = 0.0
	var pressed := false

	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _process(dt: float) -> void:
		if deny_t > 0.0:
			deny_t -= dt
		queue_redraw()

	func _draw() -> void:
		var r := minf(size.x, size.y) * 0.5
		var c := size * 0.5
		var bg := base_color
		if pressed:
			bg = bg.lightened(0.25)
		draw_circle(c, r, Color(0, 0, 0, 0.55))
		draw_circle(c, r - 3.0, bg)
		if icon != null:
			var ir := r * 1.3
			draw_texture_rect(icon, Rect2(c - Vector2(ir, ir) * 0.5, Vector2(ir, ir)), false, Color(1, 1, 1, 0.35 if locked else 1.0))
		else:
			var font := ThemeDB.fallback_font
			draw_string(font, c + Vector2(-r * 0.3, r * 0.3), letter, HORIZONTAL_ALIGNMENT_CENTER, -1, int(r * 0.9))
		if no_mana:
			draw_circle(c, r - 3.0, Color(0.1, 0.2, 0.8, 0.35))
		if cd > 0.0:
			var frac := clampf(cd / maxf(0.001, cd_max), 0.0, 1.0)
			var pts := PackedVector2Array([c])
			var n := 32
			for i in n + 1:
				var a := -PI / 2.0 + TAU * frac * float(i) / n
				pts.append(c + Vector2(cos(a), sin(a)) * (r - 3.0))
			if pts.size() >= 3:
				draw_colored_polygon(pts, Color(0, 0, 0, 0.6))
			var txt := str(ceili(cd)) if cd >= 1.0 else "%.1f" % cd
			var font := ThemeDB.fallback_font
			var fs := int(r * 0.7)
			var tw := font.get_string_size(txt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
			draw_string(font, c + Vector2(-tw * 0.5, fs * 0.35), txt, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, Color.WHITE)
		if deny_t > 0.0:
			draw_arc(c, r - 1.0, 0.0, TAU, 32, Color(1, 0.2, 0.2, 0.9), 4.0)
		else:
			draw_arc(c, r - 1.0, 0.0, TAU, 32, Color(1, 1, 1, 0.5), 2.0)
		for i in max_levels:
			var a := PI * 0.75 + (PI * 0.5) * (float(i) + 0.5) / max_levels
			draw_circle(c + Vector2(cos(a), sin(a)) * (r + 6.0), 3.0, Color.html("#ffd84a") if i < levels else Color(0, 0, 0, 0.6))


class Joystick:
	extends Control
	var active := false
	var origin := Vector2.ZERO
	var delta := Vector2.ZERO

	func _ready() -> void:
		mouse_filter = Control.MOUSE_FILTER_IGNORE

	func _draw() -> void:
		var o := origin if active else Vector2(150, size.y - 150)
		draw_circle(o, 70.0, Color(1, 1, 1, 0.12 if active else 0.06))
		draw_arc(o, 70.0, 0.0, TAU, 48, Color(1, 1, 1, 0.35), 2.0)
		draw_circle(o + delta, 32.0, Color(1, 1, 1, 0.45 if active else 0.2))


# ======================================================================= build
func _label(parent: Control, text: String, fs: int = 18, col := Color.WHITE) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", fs)
	l.add_theme_color_override("font_color", col)
	l.add_theme_constant_override("outline_size", 4)
	l.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.8))
	parent.add_child(l)
	return l


func _button(parent: Control, text: String, cb: Callable, fs: int = 18) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_size_override("font_size", fs)
	b.focus_mode = Control.FOCUS_NONE
	b.pressed.connect(cb)
	parent.add_child(b)
	return b


func _bar(parent: Control, col: Color, pos: Vector2, sz: Vector2) -> ProgressBar:
	var p := ProgressBar.new()
	p.show_percentage = false
	p.position = pos
	p.size = sz
	var fill := StyleBoxFlat.new()
	fill.bg_color = col
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0, 0, 0, 0.6)
	p.add_theme_stylebox_override("fill", fill)
	p.add_theme_stylebox_override("background", bg)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(p)
	return p


func _panel(title: String) -> PanelContainer:
	var p := PanelContainer.new()
	p.set_anchors_preset(Control.PRESET_CENTER)
	p.custom_minimum_size = Vector2(760, 480)
	p.position = Vector2(-380, -240)
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.07, 0.08, 0.12, 0.94)
	sb.border_color = Color.html("#c9a860")
	sb.set_border_width_all(2)
	sb.set_corner_radius_all(10)
	sb.set_content_margin_all(14)
	p.add_theme_stylebox_override("panel", sb)
	var vb := VBoxContainer.new()
	vb.name = "VB"
	p.add_child(vb)
	var head := HBoxContainer.new()
	head.name = "Head"
	vb.add_child(head)
	var t := _label(head, title, 26, Color.html("#ffd88a"))
	t.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	p.visible = false
	root.add_child(p)
	return p


func setup(p_game, p_view, p_audio) -> void:
	game = p_game
	view = p_view
	audio = p_audio
	layer = 10
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	var p = game.player

	# ---- joystick (drawn below everything else)
	joystick = Joystick.new()
	joystick.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(joystick)

	# ---- top bar
	var top := HBoxContainer.new()
	top.set_anchors_preset(Control.PRESET_CENTER_TOP)
	top.position = Vector2(-110, 6)
	top.custom_minimum_size = Vector2(220, 36)
	top.alignment = BoxContainer.ALIGNMENT_CENTER
	top.add_theme_constant_override("separation", 22)
	root.add_child(top)
	lbl_kb = _label(top, "0", 26, Color.html("#5ab4ff"))
	lbl_clock = _label(top, "0:00", 24)
	lbl_kr = _label(top, "0", 26, Color.html("#ff5a5a"))
	lbl_kda = _label(root, "", 15)
	lbl_kda.set_anchors_preset(Control.PRESET_CENTER_TOP)
	lbl_kda.position = Vector2(-90, 42)

	# ---- minimap (top-left)
	minimap = Minimap.new()
	minimap.hud = self
	minimap.position = Vector2(8, 8)
	minimap.size = Vector2(190, 190)
	minimap.mouse_filter = Control.MOUSE_FILTER_STOP
	root.add_child(minimap)

	# ---- hero status (under the minimap)
	var st := Control.new()
	st.position = Vector2(8, 204)
	st.size = Vector2(240, 90)
	st.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(st)
	lbl_lv = _label(st, "Lv 1  %s" % p.name, 16, Color.html(p.def["colors"]["primary"]).lightened(0.3))
	bar_hp = _bar(st, Color.html("#4aff7a"), Vector2(0, 24), Vector2(220, 16))
	lbl_hp = _label(st, "", 12)
	lbl_hp.position = Vector2(70, 23)
	bar_mp = _bar(st, Color.html("#4ab8ff"), Vector2(0, 44), Vector2(220, 12))
	lbl_mp = _label(st, "", 11)
	lbl_mp.position = Vector2(70, 41)
	bar_xp = _bar(st, Color.html("#c9a0ff"), Vector2(0, 60), Vector2(220, 6))
	lbl_buffs = _label(st, "", 14, Color.html("#ffd88a"))
	lbl_buffs.position = Vector2(0, 68)
	lbl_items = _label(root, "", 14, Color.html("#e8e0c8"))
	lbl_items.position = Vector2(8, 296)

	# ---- gold / quick buy (left)
	btn_gold = _button(root, "Gold 0", func() -> void: toggle_shop(), 18)
	btn_gold.position = Vector2(8, 322)
	var _cb1 := func() -> void:
		var id := next_recommended()
		if id != "":
			game.buy_item(game.player, id)
	btn_quick = _button(root, "", _cb1, 14)
	btn_quick.position = Vector2(8, 362)

	# ---- top-right buttons
	var tr := HBoxContainer.new()
	tr.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	tr.position = Vector2(-230, 8)
	root.add_child(tr)
	var toggle_ai := func() -> void:
		game.player.auto_pilot = not game.player.auto_pilot
	btn_auto = _button(tr, "AI", toggle_ai, 16)
	_button(tr, "Score", func() -> void: toggle_score(), 16)
	_button(tr, "Menu", func() -> void: toggle_pause(), 16)

	# ---- skill cluster (bottom-right)
	var pad := Control.new()
	pad.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	pad.position = Vector2(-330, -300)
	pad.size = Vector2(330, 300)
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(pad)
	attack_btn = _skill(pad, Vector2(200, 170), 110, _icon("attack"), "A", Color.html("#844444"))
	var spots := [Vector2(95, 205), Vector2(115, 95), Vector2(215, 50)]
	for i in 3:
		var a: Dictionary = p.ability_def(i)
		var sb := _skill(pad, spots[i], 82 if i < 2 else 90, _icon(a["id"]), String(a["name"]).left(1), Color.html(p.def["colors"]["primary"]))
		sb.max_levels = p.max_skill_level(i)
		skill_btns.append(sb)
		var idx := i
		var up := _button(pad, "+", func() -> void: game.player.level_skill(idx), 20)
		up.position = spots[i] + Vector2(-14, -14)
		up.size = Vector2(32, 32)
		skill_up.append(up)
	spell_btn = _skill(pad, Vector2(40, 120), 56, _icon(p.battle_spell), "F", Color.html("#666644"))
	recall_btn = _skill(pad, Vector2(40, 255), 52, _icon("recall"), "B", Color.html("#446688"))

	cancel_zone = _label(root, "  X  Cancel  ", 22, Color.html("#ff8080"))
	cancel_zone.set_anchors_preset(Control.PRESET_CENTER_TOP)
	cancel_zone.position = Vector2(140, 70)
	cancel_zone.size = Vector2(150, 60)
	var csb := StyleBoxFlat.new()
	csb.bg_color = Color(0.4, 0.05, 0.05, 0.7)
	csb.set_corner_radius_all(30)
	cancel_zone.add_theme_stylebox_override("normal", csb)
	cancel_zone.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cancel_zone.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	cancel_zone.visible = false

	# ---- feeds
	feed = VBoxContainer.new()
	feed.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	feed.position = Vector2(-330, 52)
	feed.size = Vector2(320, 150)
	feed.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(feed)
	announce_lbl = _label(root, "", 30)
	announce_lbl.set_anchors_preset(Control.PRESET_CENTER_TOP)
	announce_lbl.position = Vector2(-300, 110)
	announce_lbl.size = Vector2(600, 40)
	announce_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	respawn_lbl = _label(root, "", 34, Color.html("#ffb0a0"))
	respawn_lbl.set_anchors_preset(Control.PRESET_CENTER)
	respawn_lbl.position = Vector2(-200, -60)
	respawn_lbl.size = Vector2(400, 90)
	respawn_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	recall_bar = _bar(root, Color.html("#7ad0ff"), Vector2.ZERO, Vector2(260, 14))
	recall_bar.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	recall_bar.position = Vector2(-130, -150)
	recall_bar.size = Vector2(260, 14)
	recall_bar.max_value = 1.0
	recall_bar.visible = false

	_build_shop()
	_build_score()
	_build_pause()
	_build_result()

	game.on("heroKill", func(e: Dictionary) -> void: _on_kill(e))
	game.on("announce", func(e: Dictionary) -> void: announce(e["text"], e.get("kind", "")))


func _icon(id: String) -> Texture2D:
	var path := "res://assets/icons/%s.png" % id
	if ResourceLoader.exists(path):
		return load(path)
	return null


func _skill(parent: Control, center: Vector2, diameter: float, icon: Texture2D, letter: String, col: Color) -> SkillButton:
	var b := SkillButton.new()
	b.icon = icon
	b.letter = letter
	b.base_color = col.darkened(0.3)
	b.size = Vector2(diameter, diameter)
	b.position = center - Vector2(diameter, diameter) * 0.5
	parent.add_child(b)
	return b


# ======================================================================= queries for PlayerController
func joy_zone_rect() -> Rect2:
	var vs := root.get_viewport_rect().size
	return Rect2(Vector2(0, vs.y * 0.45), Vector2(vs.x * 0.42, vs.y * 0.55))


func cancel_rect() -> Rect2:
	return cancel_zone.get_global_rect().grow(20)


func is_blocking() -> bool:
	return shop_panel.visible or score_panel.visible or pause_panel.visible or result_panel.visible


## True when a screen point is over an interactive HUD element (not the world).
func point_on_ui(pos: Vector2) -> bool:
	if is_blocking():
		return true
	for c in [minimap, btn_gold, btn_quick, btn_auto, attack_btn, spell_btn, recall_btn]:
		if c.visible and c.get_global_rect().has_point(pos):
			return true
	for c in skill_btns + skill_up:
		if c.visible and c.get_global_rect().has_point(pos):
			return true
	var tr: Control = btn_auto.get_parent()
	return tr.get_global_rect().has_point(pos)


func show_joystick(origin: Vector2, delta: Vector2) -> void:
	joystick.active = true
	joystick.origin = origin
	joystick.delta = delta
	joystick.queue_redraw()


func hide_joystick() -> void:
	joystick.active = false
	joystick.delta = Vector2.ZERO
	joystick.queue_redraw()


func show_cancel(on: bool) -> void:
	cancel_zone.visible = on


func flash_skill(i: int) -> void:
	skill_btns[i].deny_t = 0.4


# ======================================================================= feeds
func _on_kill(e: Dictionary) -> void:
	var me = game.player
	var k = e["killer"]
	var v = e["victim"]
	var k_name := "Fountain"
	if k != null:
		match String(k.kind):
			"hero":
				k_name = k.name
			"tower":
				k_name = "Turret"
			"minion":
				k_name = "Minion"
			_:
				k_name = k.name if k.name != "" else "Monster"
	var row := _label(feed, "%s  x  %s" % [k_name, v.name], 16, Color.html("#8affb0") if v.team != me.team else Color.html("#ff9a8a"))
	row.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	get_tree().create_timer(6.0).timeout.connect(func() -> void:
		if is_instance_valid(row):
			row.queue_free()
	)
	while feed.get_child_count() > 5:
		var first := feed.get_child(0)
		feed.remove_child(first)
		first.queue_free()
	if k == me:
		var streak: int = me.streak
		var t := "You have slain an enemy!"
		if streak >= 5:
			t = "LEGENDARY!"
		elif streak == 4:
			t = "UNSTOPPABLE!"
		elif streak == 3:
			t = "TRIPLE KILL!"
		elif streak == 2:
			t = "DOUBLE KILL!"
		announce(t, "good")
	elif v == me:
		announce("You have been slain!", "bad")
	elif k != null and k.kind == "hero" and k.streak == 3:
		announce("%s is on a rampage!" % k.name, "good" if k.team == me.team else "bad")


func announce(text: String, kind: String = "") -> void:
	announce_lbl.text = text
	var c := Color.WHITE
	if kind == "good":
		c = Color.html("#8affb0")
	elif kind == "bad":
		c = Color.html("#ff8a7a")
	elif kind == "objective":
		c = Color.html("#ffd88a")
	announce_lbl.add_theme_color_override("font_color", c)
	announce_lbl.modulate.a = 1.0
	if _ann_tween != null and _ann_tween.is_valid():
		_ann_tween.kill()
	_ann_tween = create_tween()
	_ann_tween.tween_interval(2.2)
	_ann_tween.tween_property(announce_lbl, "modulate:a", 0.0, 0.4)


# ======================================================================= shop
func next_recommended() -> String:
	var p = game.player
	for id in game.items_data["builds"][p.role]:
		if not p.items.has(id):
			return id
	return ""


func _build_shop() -> void:
	shop_panel = _panel("Armory")
	var vb: VBoxContainer = shop_panel.get_node("VB")
	var head: HBoxContainer = vb.get_node("Head")
	shop_gold = _label(head, "0", 20, Color.html("#ffd84a"))
	_button(head, " X ", func() -> void: toggle_shop(false), 18)
	var tabs := HBoxContainer.new()
	vb.add_child(tabs)
	var cats: Array = ["Recommended"] + Array(game.items_data["categories"])
	for c in cats:
		var cat: String = c
		var _cb2 := func() -> void:
			shop_cat = cat
			_render_shop()
		_button(tabs, cat, _cb2, 16)
	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	vb.add_child(body)
	var scroll := ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(460, 300)
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body.add_child(scroll)
	shop_grid = GridContainer.new()
	shop_grid.columns = 2
	scroll.add_child(shop_grid)
	var det := VBoxContainer.new()
	det.custom_minimum_size = Vector2(250, 300)
	body.add_child(det)
	shop_detail = _label(det, "", 16)
	shop_detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	shop_detail.custom_minimum_size = Vector2(250, 200)
	var _cb3 := func() -> void:
		if sel_item != "" and game.buy_item(game.player, sel_item):
			_render_shop()
	shop_buy = _button(det, "Buy", _cb3, 20)
	_label(vb, "Inventory (tap to sell for 60%)", 14, Color(0.8, 0.8, 0.8))
	shop_inv = HBoxContainer.new()
	vb.add_child(shop_inv)


func _render_shop() -> void:
	var p = game.player
	for c in shop_grid.get_children():
		c.queue_free()
	var list: Array = []
	if shop_cat == "Recommended":
		for id in game.items_data["builds"][p.role]:
			list.append(game.items_by_id[id])
	else:
		for it in game.items_data["items"]:
			if it["cat"] == shop_cat:
				list.append(it)
	for it in list:
		var id: String = it["id"]
		var owned: bool = p.items.has(id)
		var b := _button(shop_grid, "%s%s\n%d g" % [it["name"], "  (owned)" if owned else "", int(it["cost"])], func() -> void: _select_item(id), 15)
		b.custom_minimum_size = Vector2(220, 56)
		if p.gold < float(it["cost"]):
			b.modulate = Color(1, 1, 1, 0.6)
	if sel_item == "" and not list.is_empty():
		_select_item(list[0]["id"])
	elif sel_item != "":
		_select_item(sel_item)
	for c in shop_inv.get_children():
		c.queue_free()
	for i in 6:
		var slot := i
		var txt := "-"
		if i < p.items.size():
			txt = game.items_by_id[p.items[i]]["name"]
		var _cb4 := func() -> void:
			if game.sell_item(game.player, slot):
				_render_shop()
		var b := _button(shop_inv, txt, _cb4, 12)
		b.custom_minimum_size = Vector2(118, 40)
	shop_gold.text = "Gold %d" % int(p.gold)


func _select_item(id: String) -> void:
	sel_item = id
	var it: Dictionary = game.items_by_id[id]
	var p = game.player
	shop_detail.text = "%s\n\n%s\n\nCost: %d" % [it["name"], it["desc"], int(it["cost"])]
	shop_buy.text = "Buy (%d)" % int(it["cost"])
	shop_buy.disabled = p.gold < float(it["cost"]) or p.items.size() >= 6


func toggle_shop(force = null) -> void:
	var on: bool = (not shop_panel.visible) if force == null else bool(force)
	shop_panel.visible = on
	if on:
		score_panel.visible = false
		_render_shop()
		if audio != null:
			audio.play("ui_open")


# ======================================================================= scoreboard / pause / result
func _build_score() -> void:
	score_panel = _panel("Battle Report")
	var vb: VBoxContainer = score_panel.get_node("VB")
	var head: HBoxContainer = vb.get_node("Head")
	_button(head, " X ", func() -> void: toggle_score(false), 18)
	score_text = RichTextLabel.new()
	score_text.bbcode_enabled = true
	score_text.custom_minimum_size = Vector2(720, 400)
	score_text.add_theme_font_size_override("normal_font_size", 15)
	vb.add_child(score_text)


func _score_rows(team: int) -> String:
	var s := "[b]%s[/b]\n" % ("Blue Alliance" if team == 0 else "Red Horde")
	for u in game.heroes:
		if u.team != team:
			continue
		var items := PackedStringArray()
		for id in u.items:
			items.append(String(game.items_by_id[id]["name"]).left(10))
		s += "%s%-8s Lv%-2d  %d/%d/%d  CS %-3d  %5dg  %s %s\n" % ["> " if u.is_player else "  ", u.name, u.level, u.kills, u.deaths,
			u.assists, u.cs, int(u.gold_earned), ", ".join(items), "" if u.alive else "(%ds)" % ceili(u.respawn_timer)]
	return s


func _render_score() -> void:
	score_text.text = "[code]" + _score_rows(0) + "\n" + _score_rows(1) + "[/code]"


func toggle_score(force = null) -> void:
	var on: bool = (not score_panel.visible) if force == null else bool(force)
	score_panel.visible = on
	if on:
		shop_panel.visible = false
		_render_score()


func _build_pause() -> void:
	pause_panel = _panel("Paused")
	var vb: VBoxContainer = pause_panel.get_node("VB")
	var row1 := HBoxContainer.new()
	vb.add_child(row1)
	_label(row1, "Music", 18)
	var vm := HSlider.new()
	vm.min_value = 0.0
	vm.max_value = 1.0
	vm.step = 0.05
	vm.custom_minimum_size = Vector2(300, 30)
	vm.value = audio.volume["music"] if audio != null else 0.45
	vm.value_changed.connect(func(v: float) -> void:
		if audio != null:
			audio.set_volume("music", v)
	)
	row1.add_child(vm)
	var row2 := HBoxContainer.new()
	vb.add_child(row2)
	_label(row2, "Effects", 18)
	var vs := HSlider.new()
	vs.min_value = 0.0
	vs.max_value = 1.0
	vs.step = 0.05
	vs.custom_minimum_size = Vector2(300, 30)
	vs.value = audio.volume["sfx"] if audio != null else 0.8
	vs.value_changed.connect(func(v: float) -> void:
		if audio != null:
			audio.set_volume("sfx", v)
	)
	row2.add_child(vs)
	var auto := CheckBox.new()
	auto.text = "Auto level-up skills"
	auto.button_pressed = game.player.auto_skill
	auto.toggled.connect(func(on: bool) -> void:
		game.player.auto_skill = on
		if on:
			game.player.ai.auto_level()
	)
	vb.add_child(auto)
	var help := _label(vb, "Keyboard: WASD move · Space attack · hold Q/E/R to aim at cursor, release to cast · Ctrl+Q/E/R level skill · F spell · B recall · P shop · Tab scores · Y auto-pilot · right-click to walk", 14, Color(0.8, 0.8, 0.8))
	help.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	help.custom_minimum_size = Vector2(700, 60)
	_button(vb, "Resume", func() -> void: toggle_pause(false), 22)
	var _cb5 := func() -> void:
		toggle_pause(false)
		surrender_requested.emit()
	_button(vb, "Surrender", _cb5, 22)


func toggle_pause(force = null) -> void:
	var on: bool = (not pause_panel.visible) if force == null else bool(force)
	pause_panel.visible = on
	paused = on
	pause_changed.emit(on)


func _build_result() -> void:
	result_panel = _panel("")
	result_panel.custom_minimum_size = Vector2(820, 520)
	result_panel.position = Vector2(-410, -260)


func show_result() -> void:
	shop_panel.visible = false
	score_panel.visible = false
	pause_panel.visible = false
	var vb: VBoxContainer = result_panel.get_node("VB")
	for c in vb.get_children():
		if c.name != "Head":
			c.queue_free()
	var head: HBoxContainer = vb.get_node("Head")
	var title: Label = head.get_child(0)
	var win: bool = game.winner == game.player.team
	title.text = "VICTORY" if win else "DEFEAT"
	title.add_theme_font_size_override("font_size", 48)
	title.add_theme_color_override("font_color", Color.html("#ffd84a") if win else Color.html("#ff6a5a"))
	var p = game.player
	_label(vb, "%d:%02d  ·  %d – %d  ·  You: %d/%d/%d" % [int(game.time / 60.0), int(fmod(game.time, 60.0)), game.kills[0], game.kills[1],
		p.kills, p.deaths, p.assists], 20)
	var rt := RichTextLabel.new()
	rt.bbcode_enabled = true
	rt.custom_minimum_size = Vector2(780, 330)
	rt.text = "[code]" + _score_rows(0) + "\n" + _score_rows(1) + "[/code]"
	vb.add_child(rt)
	var row := HBoxContainer.new()
	vb.add_child(row)
	_button(row, "Play Again", func() -> void: play_again.emit(), 24)
	_button(row, "Main Menu", func() -> void: main_menu.emit(), 24)
	result_panel.visible = true


# ======================================================================= per frame
func update_hud(dt: float) -> void:
	var g = game
	var p = g.player
	lbl_kb.text = str(g.kills[0])
	lbl_kr.text = str(g.kills[1])
	lbl_clock.text = "%d:%02d" % [int(g.time / 60.0), int(fmod(g.time, 60.0))]
	lbl_kda.text = "%d / %d / %d  ·  CS %d" % [p.kills, p.deaths, p.assists, p.cs]
	btn_gold.text = "Gold %d" % int(p.gold)
	bar_hp.max_value = float(p.stats["hp"])
	bar_hp.value = p.hp
	lbl_hp.text = "%d / %d" % [ceili(p.hp), roundi(p.stats["hp"])]
	if float(p.stats["mana"]) > 0.0:
		bar_mp.max_value = float(p.stats["mana"])
		bar_mp.value = p.mana
		lbl_mp.text = "%d / %d" % [int(p.mana), roundi(p.stats["mana"])]
	else:
		bar_mp.value = 0.0
		lbl_mp.text = "No mana"
	var B: Dictionary = g.balance
	var table: Array = B["xpTable"]
	var max_lv: int = int(B["maxLevel"])
	var cur: float = table[p.level - 1]
	var nxt: float = table[p.level] if p.level < table.size() else cur
	bar_xp.max_value = 1.0
	bar_xp.value = 1.0 if p.level >= max_lv else clampf((p.xp - cur) / maxf(1.0, nxt - cur), 0.0, 1.0)
	lbl_lv.text = "Lv %d  %s" % [p.level, p.name]
	btn_auto.text = "AI: ON" if p.auto_pilot else "AI"
	for i in 3:
		var sb: SkillButton = skill_btns[i]
		var lv: int = p.skill_lv[i]
		sb.locked = lv == 0
		sb.no_mana = lv > 0 and p.mana < p.mana_cost(i)
		sb.cd = float(p.cds[i])
		sb.cd_max = float(p.cd_max[i])
		sb.levels = lv
		(skill_up[i] as Button).visible = p.can_level_skill(i) and not p.auto_skill
	var spl: SkillButton = spell_btn
	spl.cd = p.spell_cd
	spl.cd_max = float(g.balance["battleSpells"][p.battle_spell]["cd"])
	# quick buy
	var rec := next_recommended()
	if rec != "":
		var it: Dictionary = g.items_by_id[rec]
		var can: bool = p.gold >= float(it["cost"]) and p.items.size() < 6
		btn_quick.visible = can
		btn_quick.text = "Buy %s" % it["name"]
	else:
		btn_quick.visible = false
	var names := PackedStringArray()
	for id in p.items:
		names.append(String(g.items_by_id[id]["name"]))
	lbl_items.text = " | ".join(names)
	var bl := PackedStringArray()
	for b in p.buffs:
		if b.has("jungle"):
			bl.append(String(b["jungle"]).capitalize())
	lbl_buffs.text = "  ".join(bl)
	respawn_lbl.visible = not p.alive
	if not p.alive:
		respawn_lbl.text = "Respawning in\n%d" % ceili(p.respawn_timer)
	recall_bar.visible = p.recall > 0.0
	if p.recall > 0.0:
		recall_bar.value = 1.0 - p.recall / float(B["recallTime"])
	_mini_t += dt
	if _mini_t > 0.1:
		_mini_t = 0.0
		minimap.queue_redraw()
	if shop_panel.visible:
		shop_gold.text = "Gold %d" % int(p.gold)
	if score_panel.visible:
		_score_t += dt
		if _score_t > 1.0:
			_score_t = 0.0
			_render_score()
