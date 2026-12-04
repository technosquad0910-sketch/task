extends Node
## Audio manager: plays the original OGG sfx/music with simple distance
## attenuation (same names / rules as web/src/audio/audio.js) and subscribes
## to core game events.

const SFX := ["sword_swing", "hit_flesh", "hit_metal", "arrow_shot", "gun_shot", "magic_cast", "magic_bolt", "explosion",
	"big_explosion", "heal", "shield", "frost", "lightning", "dash", "blink", "stun", "level_up", "gold", "buy", "tower_shot",
	"tower_destroyed", "minion_death", "hero_death", "monster_roar", "recall", "respawn", "ui_click", "ui_open",
	"kill_announce", "victory", "defeat", "ultimate", "footstep"]
const POOL_SIZE := 16

var volume := {"master": 0.8, "sfx": 0.8, "music": 0.45}
var listener := Vector2.ZERO  # (x, z) of the player
var streams: Dictionary = {}
var last_play: Dictionary = {}
var pool: Array = []
var pool_idx: int = 0
var music_a: AudioStreamPlayer
var music_b: AudioStreamPlayer
var music_name: String = ""
var _game = null


func _ready() -> void:
	for i in POOL_SIZE:
		var p := AudioStreamPlayer.new()
		add_child(p)
		pool.append(p)
	music_a = AudioStreamPlayer.new()
	music_b = AudioStreamPlayer.new()
	add_child(music_a)
	add_child(music_b)
	for s in SFX:
		_load("sfx_" + s)


func _load(name_: String) -> AudioStream:
	if streams.has(name_):
		return streams[name_]
	var path := "res://assets/audio/%s.ogg" % name_
	var st: AudioStream = null
	if ResourceLoader.exists(path):
		st = load(path)
	streams[name_] = st
	return st


func _now() -> float:
	return Time.get_ticks_msec() / 1000.0


## x/z = NAN for non-positional sounds.
func play(name_: String, x: float = NAN, z: float = NAN, vol: float = 1.0, gap: float = 0.04, rate: float = -1.0) -> void:
	var st: AudioStream = _load("sfx_" + name_)
	if st == null:
		return
	var now := _now()
	if last_play.has(name_) and now - float(last_play[name_]) < gap:
		return
	last_play[name_] = now
	var g := vol
	if not is_nan(x):
		var d := Vector2(x, z).distance_to(listener)
		if d > 40.0:
			return
		g *= pow(maxf(0.0, 1.0 - d / 40.0), 1.5)
	g *= volume["sfx"] * volume["master"]
	if g < 0.02 * volume["master"] * volume["sfx"] or g <= 0.0001:
		return
	var p: AudioStreamPlayer = pool[pool_idx]
	pool_idx = (pool_idx + 1) % POOL_SIZE
	p.stream = st
	p.volume_db = linear_to_db(g)
	p.pitch_scale = rate if rate > 0.0 else 0.94 + randf() * 0.12
	p.play()


func play_music(name_: String) -> void:
	if music_name == name_:
		return
	music_name = name_
	var st: AudioStream = _load(name_)
	if st == null:
		return
	if st is AudioStreamOggVorbis:
		var _c101: AudioStreamOggVorbis = st
		_c101.loop = true
	# crossfade: old player fades out, new one fades in
	var old := music_a
	music_a = music_b
	music_b = old
	music_a.stream = st
	music_a.volume_db = -60.0
	music_a.play()
	var target_db := linear_to_db(maxf(0.0001, volume["music"] * volume["master"]))
	var tw := create_tween()
	tw.tween_property(music_a, "volume_db", target_db, 1.5)
	if music_b.playing:
		var tw2 := create_tween()
		tw2.tween_property(music_b, "volume_db", -60.0, 1.0)
		tw2.tween_callback(music_b.stop)


func stop_music() -> void:
	music_a.stop()
	music_b.stop()
	music_name = ""


func set_volume(kind: String, v: float) -> void:
	volume[kind] = v
	if music_a and music_a.playing:
		music_a.volume_db = linear_to_db(maxf(0.0001, volume["music"] * volume["master"]))


static func _cast_sound(id: String, model: String) -> String:
	if id in ["kaelen_1", "thorne_1", "ryn_2", "bram_u"]:
		return "dash"
	if id in ["vex_1", "vex_2"]:
		return "blink"
	if id == "lyra_2":
		return "frost"
	if id == "bram_1":
		return "lightning"
	if id in ["mira_1", "mira_u"]:
		return "heal"
	if id in ["kaelen_2", "thorne_2"]:
		return "shield"
	if id.begins_with("seren") or id == "ryn_1":
		return "gun_shot" if model == "gunner" else "arrow_shot"
	if id == "grak_1":
		return "sword_swing"
	return "magic_cast"


func bind_game(game) -> void:
	_game = game
	game.on("attack", func(e: Dictionary) -> void:
		var u = e["unit"]
		var me = game.player
		if u.kind == "hero":
			var model: String = u.def["model"]
			var s := "arrow_shot" if model == "archer" else ("gun_shot" if model == "gunner" else ("sword_swing" if u.melee else "magic_bolt"))
			play(s, u.x, u.z, 0.8 if u == me else 0.5)
		elif u.kind == "tower" or u.kind == "nexus":
			play("tower_shot", u.x, u.z, 0.7, 0.1)
		elif u.kind == "minion" and randf() < 0.25:
			play("sword_swing" if u.melee else "magic_bolt", u.x, u.z, 0.2, 0.12)
	)
	game.on("damage", func(e: Dictionary) -> void:
		if not e["attack"] or e["target"] == null:
			return
		var t = e["target"]
		if e["src"] == game.player or t == game.player:
			play("hit_metal" if t.kind == "tower" else "hit_flesh", t.x, t.z, 0.55, 0.06)
	)
	game.on("cast", func(e: Dictionary) -> void:
		var u = e["unit"]
		var a: Dictionary = u.ability_def(e["index"])
		var me: bool = u == game.player
		play(_cast_sound(a["id"], u.def["model"]), u.x, u.z, 0.9 if me else 0.6)
		if int(e["index"]) == 2:
			play("ultimate", u.x, u.z, 0.8 if me else 0.5)
	)
	game.on("death", func(e: Dictionary) -> void:
		var u = e["unit"]
		if u.kind == "minion":
			play("minion_death", u.x, u.z, 0.4, 0.1)
		elif u.kind == "hero":
			play("hero_death", u.x, u.z, 0.9)
		elif u.kind == "tower" or u.kind == "nexus":
			play("tower_destroyed", u.x, u.z, 1.0)
		elif u.kind == "monster":
			play("monster_roar", u.x, u.z, 0.8)
	)
	game.on("heroKill", func(_e: Dictionary) -> void: play("kill_announce", NAN, NAN, 0.8))
	game.on("levelUp", func(e: Dictionary) -> void:
		if e["unit"] == game.player:
			play("level_up")
	)
	game.on("gold", func(e: Dictionary) -> void:
		if e["unit"] == game.player:
			play("gold", NAN, NAN, 0.35, 0.08)
	)
	game.on("buy", func(e: Dictionary) -> void:
		if e["unit"] == game.player:
			play("buy")
	)
	game.on("recallStart", func(e: Dictionary) -> void:
		if e["unit"] == game.player:
			play("recall")
	)
	game.on("respawn", func(e: Dictionary) -> void:
		if e["unit"] == game.player:
			play("respawn")
	)
	game.on("spell", func(e: Dictionary) -> void:
		play("blink" if e["spell"] == "flash" else "heal", e["unit"].x, e["unit"].z, 0.8)
	)
	game.on("vfx", func(e: Dictionary) -> void:
		var typ: String = e["type"]
		if typ == "explosion" and float(e.get("radius", 0.0)) > 3.5:
			play("explosion", e["x"], e["z"], 0.7, 0.08)
		elif typ == "quake":
			play("big_explosion", e["x"], e["z"], 0.7, 0.1)
		elif typ == "lightning":
			play("lightning", e["x"], e["z"], 0.6, 0.1)
	)
	game.on("spawn", func(e: Dictionary) -> void:
		var u = e["unit"]
		if u.kind == "monster" and (u.monster_type == "wyrm" or u.monster_type == "golem"):
			play("monster_roar", NAN, NAN, 0.6)
	)
