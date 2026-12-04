extends Node3D
## Entry point: menu -> match -> result -> menu. Owns the fixed-step loop
## (STEP = 1/30, at most 6 steps per frame, same as web/src/main.js).

const WorldView := preload("res://scripts/render/world_view.gd")
const Hud := preload("res://scripts/ui/hud.gd")
const Menu := preload("res://scripts/ui/menu.gd")
const PlayerController := preload("res://scripts/input/player_controller.gd")
const AudioManager := preload("res://scripts/audio/audio_manager.gd")

var data: Dictionary = {}
var audio  # AudioManager
var menu  # Menu
var game: LoeGame = null
var view = null  # WorldView
var hud = null  # Hud
var ctl = null  # PlayerController
var acc: float = 0.0
var paused: bool = false


func _ready() -> void:
	data = LoeGame.load_data()
	audio = AudioManager.new()
	add_child(audio)
	menu = Menu.new()
	add_child(menu)
	menu.setup(data, audio, start_match)
	menu.title()
	audio.play_music("music_menu")


func start_match(cfg: Dictionary) -> void:
	end_match(false)
	game = LoeGame.new({
		"heroes_data": data["heroes"], "items_data": data["items"], "balance": data["balance"],
		"blue": cfg["blue"], "red": cfg["red"], "player": cfg["player"],
		"difficulty": cfg["difficulty"], "spell": cfg["spell"],
	})
	view = WorldView.new()
	add_child(view)
	view.setup(game)
	audio.bind_game(game)
	audio.play_music("music_battle")
	hud = Hud.new()
	add_child(hud)
	hud.setup(game, view, audio)
	hud.surrender_requested.connect(_on_surrender)
	hud.pause_changed.connect(_on_pause)
	hud.play_again.connect(_on_back_to_menu)
	hud.main_menu.connect(_on_back_to_menu)
	ctl = PlayerController.new()
	add_child(ctl)
	ctl.setup(game, view, hud)
	game.on("gameOver", _on_game_over)
	acc = 0.0
	paused = false


func _on_surrender() -> void:
	if game != null and not game.over:
		game.force_end(1 - int(game.player.team))


func _on_pause(on: bool) -> void:
	paused = on


func _on_game_over(e: Dictionary) -> void:
	var win: int = int(e["winner"])
	for nx in game.nexus:
		if int(nx.team) != win:
			view.cam_free = Vector2(nx.x, nx.z)
	var won: bool = win == int(game.player.team)
	audio.stop_music()
	audio.play("victory" if won else "defeat")
	var t := get_tree().create_timer(3.0)
	t.timeout.connect(func() -> void:
		if hud != null:
			hud.show_result()
	)


func _on_back_to_menu() -> void:
	end_match(true)


func end_match(show_menu: bool) -> void:
	for n in [ctl, hud, view]:
		if n != null and is_instance_valid(n):
			n.queue_free()
	ctl = null
	hud = null
	view = null
	if game != null:
		game.dispose()
		game = null
	paused = false
	if show_menu:
		menu.title()
		audio.play_music("music_menu")


func _process(delta: float) -> void:
	if game == null:
		return
	var dt := minf(0.1, delta)
	if not paused:
		ctl.update(dt)
		acc += dt
		var steps := 0
		while acc >= LoeGame.STEP and steps < 6:
			game.update(LoeGame.STEP)
			acc -= LoeGame.STEP
			steps += 1
		if steps >= 6:
			acc = 0.0
	view.render_frame(dt, acc / LoeGame.STEP)
	hud.update_hud(dt)
	if game.player != null:
		audio.listener = Vector2(game.player.x, game.player.z)
