extends CanvasLayer
## Front-end screens (spirit of web/src/ui/menus.js): title, how-to-play and
## hero select with all 10 heroes, difficulty + battle spell, Lock In.
## Calls on_start.call(cfg) with {blue, red, player, difficulty, spell}.

var data: Dictionary = {}
var audio = null
var on_start: Callable
var root: Control
var sel: String = ""
var difficulty: String = "normal"
var spell: String = "flash"
var _detail: RichTextLabel
var _cards: Dictionary = {}


func setup(p_data: Dictionary, p_audio, p_on_start: Callable) -> void:
	data = p_data
	audio = p_audio
	on_start = p_on_start
	layer = 20
	sel = data["heroes"]["heroes"][0]["id"]


func _clear() -> void:
	if root != null:
		root.queue_free()
	root = Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(root)
	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.06, 0.07, 0.12, 0.96)
	root.add_child(bg)


func _click() -> void:
	if audio != null:
		audio.play("ui_click")


func _label(parent: Control, text: String, fs: int, col := Color.WHITE) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", fs)
	l.add_theme_color_override("font_color", col)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	parent.add_child(l)
	return l


func _button(parent: Control, text: String, cb: Callable, fs: int = 24) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_size_override("font_size", fs)
	b.focus_mode = Control.FOCUS_NONE
	b.custom_minimum_size = Vector2(220, 54)
	b.pressed.connect(func() -> void:
		_click()
		cb.call()
	)
	parent.add_child(b)
	return b


func _center_box() -> VBoxContainer:
	var c := CenterContainer.new()
	c.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(c)
	var vb := VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.add_theme_constant_override("separation", 14)
	c.add_child(vb)
	return vb


func title() -> void:
	visible = true
	_clear()
	var vb := _center_box()
	_label(vb, "LEGENDS", 72, Color.html("#ffd88a"))
	_label(vb, "of", 28, Color.html("#c9a860"))
	_label(vb, "ETERNITY", 72, Color.html("#ffd88a"))
	_label(vb, "5v5 Fantasy Battle Arena", 22, Color(0.8, 0.85, 1.0))
	_button(vb, "Battle", func() -> void:
		if audio != null:
			audio.play_music("music_menu")
		hero_select()
	, 30)
	_button(vb, "How to Play", func() -> void: how_to())
	_label(vb, "Original game · Three lanes · 10 heroes · Touch & keyboard", 16, Color(0.6, 0.6, 0.7))


func how_to() -> void:
	_clear()
	var vb := _center_box()
	var t := RichTextLabel.new()
	t.bbcode_enabled = true
	t.custom_minimum_size = Vector2(900, 460)
	t.add_theme_font_size_override("normal_font_size", 18)
	t.text = "[b]Goal:[/b] destroy the enemy Eternal Crystal (nexus). Each lane has three turrets; a turret is invulnerable until the one before it falls, and the crystal is shielded until a base turret is destroyed. Turrets take heavily reduced damage unless your minions are nearby.\n\n" \
		+ "[b]Economy:[/b] last-hit minions and monsters for gold, kill heroes for bounties, buy items in the Armory (gold button). Level up (max 15) and spend skill points with the + buttons. Ultimates unlock at levels 4 / 8 / 12.\n\n" \
		+ "[b]Touch:[/b] left thumb virtual joystick; big button attacks; tap a skill to auto-cast or drag it to aim (drag onto X to cancel). Small buttons: battle spell and recall. Drag the minimap to look around.\n\n" \
		+ "[b]Keyboard & mouse:[/b] WASD move (or right-click), Space attack, hold Q/E/R to aim at the cursor and release to cast, Ctrl+Q/E/R level skill, F spell, B recall, P shop, Tab scores, Y auto-pilot, Esc menu."
	vb.add_child(t)
	_button(vb, "Back", func() -> void: title())


func hero_select() -> void:
	_clear()
	var heroes: Array = data["heroes"]["heroes"]
	var outer := VBoxContainer.new()
	outer.set_anchors_preset(Control.PRESET_FULL_RECT)
	outer.offset_left = 20
	outer.offset_top = 14
	outer.offset_right = -20
	outer.offset_bottom = -14
	root.add_child(outer)
	var head := HBoxContainer.new()
	outer.add_child(head)
	var ht := _label(head, "Choose your Legend", 32, Color.html("#ffd88a"))
	ht.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ht.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	var diff_btns: Array = []
	for d in ["easy", "normal", "hard"]:
		var dd: String = d
		var b := Button.new()
		b.text = dd.capitalize()
		b.toggle_mode = true
		b.button_pressed = dd == difficulty
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 20)
		head.add_child(b)
		diff_btns.append(b)
		b.pressed.connect(func() -> void:
			difficulty = dd
			for x in diff_btns:
				x.button_pressed = x.text == dd.capitalize()
			_click()
		)
	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 18)
	outer.add_child(body)
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 8)
	grid.add_theme_constant_override("v_separation", 8)
	body.add_child(grid)
	_cards.clear()
	for hd in heroes:
		var id: String = hd["id"]
		var card := Button.new()
		card.text = "%s\n%s" % [hd["name"], hd["role"]]
		card.custom_minimum_size = Vector2(170, 78)
		card.focus_mode = Control.FOCUS_NONE
		card.add_theme_font_size_override("font_size", 18)
		var sb := StyleBoxFlat.new()
		sb.bg_color = Color.html(hd["colors"]["primary"]).darkened(0.35)
		sb.set_corner_radius_all(8)
		sb.border_color = Color.html(hd["colors"]["accent"])
		sb.set_border_width_all(0)
		card.add_theme_stylebox_override("normal", sb)
		var sbh: StyleBoxFlat = sb.duplicate()
		sbh.bg_color = Color.html(hd["colors"]["primary"]).darkened(0.15)
		card.add_theme_stylebox_override("hover", sbh)
		card.add_theme_stylebox_override("pressed", sbh)
		card.pressed.connect(func() -> void:
			sel = id
			_click()
			_show_detail()
		)
		grid.add_child(card)
		_cards[id] = sb
	_detail = RichTextLabel.new()
	_detail.bbcode_enabled = true
	_detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_detail.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_detail.add_theme_font_size_override("normal_font_size", 17)
	_detail.add_theme_font_size_override("bold_font_size", 19)
	body.add_child(_detail)
	var foot := HBoxContainer.new()
	foot.add_theme_constant_override("separation", 12)
	outer.add_child(foot)
	var sl := _label(foot, "Battle spell:", 20)
	sl.horizontal_alignment = HORIZONTAL_ALIGNMENT_LEFT
	var spell_btns: Array = []
	for k in ["flash", "heal"]:
		var kk: String = k
		var b := Button.new()
		b.text = String(data["balance"]["battleSpells"][kk]["name"])
		b.tooltip_text = String(data["balance"]["battleSpells"][kk]["desc"])
		b.toggle_mode = true
		b.button_pressed = kk == spell
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 20)
		var ic := "res://assets/icons/%s.png" % kk
		if ResourceLoader.exists(ic):
			b.icon = load(ic)
			b.expand_icon = false
		foot.add_child(b)
		spell_btns.append(b)
		b.pressed.connect(func() -> void:
			spell = kk
			for i in spell_btns.size():
				spell_btns[i].button_pressed = ["flash", "heal"][i] == kk
			_click()
		)
	var sp := Control.new()
	sp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foot.add_child(sp)
	_button(foot, "Back", func() -> void: title(), 22)
	_button(foot, "Lock In", func() -> void: _lock_in(), 26)
	_show_detail()


func _show_detail() -> void:
	var d: Dictionary = {}
	for hd in data["heroes"]["heroes"]:
		if hd["id"] == sel:
			d = hd
	for id in _cards:
		var sb: StyleBoxFlat = _cards[id]
		sb.set_border_width_all(4 if id == sel else 0)
	var st: Dictionary = d["stats"]
	var bar := func(label: String, v: float, mx: float) -> String:
		var n := int(clampf(v / mx, 0.0, 1.0) * 20.0)
		return "%-11s [color=#ffd88a]%s[/color][color=#444]%s[/color]\n" % [label, "|".repeat(n), "|".repeat(20 - n)]
	var t := "[font_size=34][b]%s[/b][/font_size]  [i]%s[/i]   [color=%s]%s[/color]\n%s\n\n" % [d["name"], d["title"], d["colors"]["accent"], d["role"], d["lore"]]
	t += "[code]"
	t += bar.call("Durability", float(st["hp"]) + float(st["armor"]) * 20.0, 3800.0)
	t += bar.call("Offense", float(st["atk"]) * (1.0 if d["melee"] else 1.1) + (40.0 if d["dtype"] == "magic" else 0.0), 150.0)
	t += bar.call("Mobility", float(st["ms"]), 8.0)
	t += bar.call("Range", float(st["range"]), 8.0)
	t += "[/code]\n"
	t += "[b]P · %s[/b] (Passive)\n%s\n\n" % [d["passive"]["name"], d["passive"]["desc"]]
	var abil: Array = d["abilities"]
	for i in abil.size():
		var a: Dictionary = abil[i]
		var ic := "res://assets/icons/%s.png" % a["id"]
		var img := "[img=40x40]%s[/img] " % ic if ResourceLoader.exists(ic) else ""
		t += "%s[b]%s[/b] (%s · CD %ss)\n%s\n\n" % [img, a["name"], "Ultimate" if i == 2 else "Skill %d" % (i + 1), str(a["cd"][0]), a["desc"]]
	_detail.text = t


## Fill a team of 5 with role coverage (port of draftTeam in menus.js).
static func draft_team(heroes: Array, fixed: Array) -> Array:
	var team: Array = fixed.duplicate()
	var role_of := {}
	for hd in heroes:
		role_of[hd["id"]] = hd["role"]
	var want := ["Marksman", "Mage", "Tank", "Fighter", "Assassin", "Support"]
	var shuffled: Array = []
	for hd in heroes:
		shuffled.append(hd["id"])
	shuffled.shuffle()
	for role in want:
		if team.size() >= 5:
			break
		var has := false
		for id in team:
			if role_of[id] == role:
				has = true
		if has:
			continue
		for id in shuffled:
			if not team.has(id) and role_of[id] == role:
				team.append(id)
				break
	for id in shuffled:
		if team.size() >= 5:
			break
		if not team.has(id):
			team.append(id)
	return team.slice(0, 5)


func _lock_in() -> void:
	var heroes: Array = data["heroes"]["heroes"]
	var blue := draft_team(heroes, [sel])
	var rest: Array = []
	for hd in heroes:
		if not blue.has(hd["id"]):
			rest.append(hd)
	var red := draft_team(rest, [])
	visible = false
	if root != null:
		root.queue_free()
		root = null
	on_start.call({"blue": blue, "red": red, "player": sel, "difficulty": difficulty, "spell": spell})
