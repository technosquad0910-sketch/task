extends Node3D
## WorldView: renders a core LoeGame procedurally (spirit of web/src/render/*).
## Terrain (splat-blended ShaderMaterial), water strip, MultiMesh forest/rocks,
## primitive-built heroes/minions/towers/nexus/monsters with procedural
## animation, projectiles, CPUParticles3D bursts for vfx events, health bars,
## floating combat text and a follow camera (offset (0,24,15.5)).

const Util = preload("res://scripts/core/util.gd")
const MapLayout = preload("res://scripts/core/map_layout.gd")

const SIZE := (MapLayout.BOUND + 14.0) * 2.0
const SPLAT_N := 256
const GRID_N := 150
const CAM_OFFSET := Vector3(0.0, 24.0, 15.5)
const VIEW_R2 := 70.0 * 70.0

const TERRAIN_SHADER := """
shader_type spatial;
render_mode cull_disabled, specular_disabled;
uniform sampler2D splat : filter_linear, repeat_disable;
uniform sampler2D t_grass : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D t_dirt : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D t_stone : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D t_sand : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D t_noise : filter_linear_mipmap, repeat_enable;
uniform float rep = 28.0;
uniform float size = 252.0;
varying vec2 map_uv;
void vertex() {
	vec3 w = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	map_uv = (w.xz + vec2(size * 0.5)) / size;
}
void fragment() {
	vec4 sp = texture(splat, map_uv);
	vec2 tuv = map_uv * rep;
	float nz = texture(t_noise, map_uv * 6.0).r;
	float nz2 = texture(t_noise, map_uv * 23.0).r;
	vec3 grass = texture(t_grass, tuv * 1.4).rgb * (0.72 + 0.36 * nz);
	grass = mix(grass, grass * vec3(1.08, 1.0, 0.75), smoothstep(0.55, 0.8, nz2));
	vec3 dirt = texture(t_dirt, tuv * 1.3).rgb;
	vec3 stone = texture(t_stone, tuv * 1.6).rgb;
	vec3 sand = texture(t_sand, tuv).rgb;
	float lane = smoothstep(0.15, 0.85, sp.r + (nz - 0.5) * 0.35);
	vec3 col = mix(grass, dirt, lane);
	col = mix(col, sand * 0.85, smoothstep(0.05, 0.6, sp.g));
	col = mix(col, stone, smoothstep(0.3, 0.7, sp.b));
	ALBEDO = col;
	ROUGHNESS = 0.92;
}
"""

const WATER_SHADER := """
shader_type spatial;
render_mode blend_mix, depth_draw_never, cull_disabled, unshaded;
uniform sampler2D t_noise : filter_linear_mipmap, repeat_enable;
varying vec3 w_pos;
void vertex() { w_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz; }
void fragment() {
	float t = TIME;
	float n1 = texture(t_noise, w_pos.xz * 0.04 + vec2(t * 0.02, t * 0.03)).r;
	float n2 = texture(t_noise, w_pos.xz * 0.09 - vec2(t * 0.035, t * 0.01)).r;
	float n = n1 * 0.6 + n2 * 0.4;
	float edge = smoothstep(0.0, 0.25, UV.x) * smoothstep(1.0, 0.75, UV.x);
	vec3 col = mix(vec3(0.2, 0.75, 0.85), vec3(0.05, 0.32, 0.55), edge * 0.8);
	col += smoothstep(0.62, 0.75, n) * 0.35;
	ALBEDO = col;
	ALPHA = 0.72 * edge + 0.08;
}
"""

var game = null
var camera: Camera3D
var sun: DirectionalLight3D
var focus := Vector3.ZERO
var cam_free = null  # Vector2 (x, z) or null: minimap look-around / game over
var cam_zoom: float = 1.0
var shake: float = 0.0
var units_v: Dictionary = {}  # unit id -> visual Dictionary
var projs_v: Dictionary = {}  # projectile id -> Node3D
var aim_root: Node3D
var aim_ring: MeshInstance3D
var aim_arrow: MeshInstance3D
var aim_spot: MeshInstance3D
var sel_ring: MeshInstance3D
var target_ring: MeshInstance3D
var _mats: Dictionary = {}
var _texts: int = 0


# ------------------------------------------------------------------ helpers
static func height_at(x: float, z: float) -> float:
	var rd := MapLayout.river_dist(x, z)
	var h := 0.0
	if rd < 7.0 and absf(x) < 104.0:
		h -= 1.1 * pow(1.0 - rd / 7.0, 1.5)
	# gentle jungle undulation
	var ld := MapLayout.lane_dist(x, z)
	if ld > 8.0 and rd > 8.0:
		h += minf(1.0, (ld - 8.0) / 10.0) * (0.35 * sin(x * 0.11) * cos(z * 0.13) + 0.25 * sin((x + z) * 0.05))
	for b in MapLayout.BASES:
		var d := Util.dist(x, z, b["nexus"][0], b["nexus"][1])
		if d < 26.0:
			h = maxf(h, 0.25 * minf(1.0, (26.0 - d) / 3.0))
	return h


func _mat(hex: String, emissive: float = 0.0, alpha: float = 1.0, unshaded: bool = false, metal: float = 0.0) -> StandardMaterial3D:
	var key := "%s|%.2f|%.2f|%s|%.2f" % [hex, emissive, alpha, unshaded, metal]
	if _mats.has(key):
		return _mats[key]
	var m := StandardMaterial3D.new()
	var c := Color.html(hex)
	c.a = alpha
	m.albedo_color = c
	m.roughness = 0.6
	m.metallic = metal
	if emissive > 0.0:
		m.emission_enabled = true
		m.emission = Color.html(hex)
		m.emission_energy_multiplier = emissive
	if alpha < 1.0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if unshaded:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_mats[key] = m
	return m


func _fx_mat(c: Color, alpha: float) -> StandardMaterial3D:
	# fresh material per effect so it can be faded independently
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	m.no_depth_test = false
	m.albedo_color = Color(c.r, c.g, c.b, alpha)
	return m


func _mi(mesh: Mesh, mat: Material, pos: Vector3, parent: Node3D) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	m.mesh = mesh
	m.material_override = mat
	m.position = pos
	parent.add_child(m)
	return m


func _pivot(parent: Node3D, pos: Vector3) -> Node3D:
	var p := Node3D.new()
	p.position = pos
	parent.add_child(p)
	return p


static func _box(w: float, h: float, d: float) -> BoxMesh:
	var m := BoxMesh.new()
	m.size = Vector3(w, h, d)
	return m


static func _cyl(rt: float, rb: float, h: float, seg: int = 10) -> CylinderMesh:
	var m := CylinderMesh.new()
	m.top_radius = rt
	m.bottom_radius = rb
	m.height = h
	m.radial_segments = seg
	m.rings = 1
	return m


static func _sph(r: float, seg: int = 12) -> SphereMesh:
	var m := SphereMesh.new()
	m.radius = r
	m.height = r * 2.0
	m.radial_segments = seg
	m.rings = maxi(4, int(seg * 0.5))
	return m


static func _cap(r: float, length: float) -> CapsuleMesh:
	var m := CapsuleMesh.new()
	m.radius = r
	m.height = length + r * 2.0
	m.radial_segments = 8
	m.rings = 2
	return m


static func _ring_mesh(inner: float, outer: float) -> TorusMesh:
	var m := TorusMesh.new()
	m.inner_radius = inner
	m.outer_radius = outer
	m.rings = 32
	m.ring_segments = 4
	return m


static func _disc_mesh() -> CylinderMesh:
	return _cyl(1.0, 1.0, 0.02, 32)


static func _tex(name_: String) -> Texture2D:
	var p := "res://assets/textures/%s.png" % name_
	if ResourceLoader.exists(p):
		return load(p)
	return null


# ------------------------------------------------------------------ setup
func setup(p_game) -> void:
	game = p_game
	_build_env()
	_build_terrain()
	_build_forest()
	_build_bases()
	_build_overlays()
	game.on("vfx", func(e: Dictionary) -> void: handle_vfx(e))
	game.on("damage", func(e: Dictionary) -> void: _on_damage(e))
	game.on("heal", func(e: Dictionary) -> void:
		if e["target"].kind == "hero" and float(e["amount"]) > 30.0:
			float_text(e["target"], "+%d" % roundi(e["amount"]), Color.html("#6aff8a"), 0.9)
	)
	game.on("gold", func(e: Dictionary) -> void:
		if e["unit"] == game.player and float(e["amount"]) >= 20.0:
			float_text(e["unit"], "+%dg" % roundi(e["amount"]), Color.html("#ffd84a"), 0.8, 2.6)
	)
	game.on("levelUp", func(e: Dictionary) -> void:
		var u = e["unit"]
		burst(Vector3(u.x, 0.3, u.z), Color.html("#ffe27a"), 30, 3.0, 0.25, 1.0, 1.6)
		handle_vfx({"type": "ring", "x": u.x, "z": u.z, "radius": 2.5, "color": "#ffe27a", "dur": 0.8})
	)
	game.on("shake", func(e: Dictionary) -> void: shake = maxf(shake, float(e["power"])))
	game.on("death", func(e: Dictionary) -> void: _on_death(e))
	game.on("recallStart", func(e: Dictionary) -> void:
		handle_vfx({"type": "aura", "unit": e["unit"], "color": "#7ad0ff", "dur": float(game.balance["recallTime"])})
	)
	game.on("respawn", func(e: Dictionary) -> void:
		handle_vfx({"type": "blink", "x": e["unit"].x, "z": e["unit"].z, "color": "#ffffff"})
	)


func _build_env() -> void:
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color.html("#7fb4d8")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color.html("#cfe0f0")
	env.ambient_light_energy = 0.7
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.fog_enabled = true
	env.fog_light_color = Color.html("#9cc6dc")
	env.fog_density = 0.004
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	sun.light_color = Color.html("#fff1d6")
	sun.light_energy = 1.3
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 80.0
	sun.rotation = Vector3(deg_to_rad(-55.0), deg_to_rad(-40.0), 0.0)
	add_child(sun)
	camera = Camera3D.new()
	camera.fov = 42.0
	camera.near = 0.5
	camera.far = 400.0
	add_child(camera)
	camera.make_current()


func _build_splat() -> ImageTexture:
	var img := Image.create(SPLAT_N, SPLAT_N, false, Image.FORMAT_RGB8)
	var camps := MapLayout.camp_layout()
	for py in SPLAT_N:
		var z := (py + 0.5) / SPLAT_N * SIZE - SIZE * 0.5
		for px in SPLAT_N:
			var x := (px + 0.5) / SPLAT_N * SIZE - SIZE * 0.5
			var ld := MapLayout.lane_dist(x, z)
			var lane := 1.0 - smoothstep(4.0, 7.5, ld)
			for c in camps:
				var cr := 9.0 if (c["type"] == "wyrm" or c["type"] == "golem") else 5.0
				if Util.dist(x, z, c["x"], c["z"]) < cr:
					lane = maxf(lane, 0.45)
			var rd := Util.dist_point_seg(x, z, -104.0, -104.0, 104.0, 104.0)
			var river := 1.0 - smoothstep(4.5, 8.5, rd)
			var stone := 0.0
			for b in MapLayout.BASES:
				var dn := Util.dist(x, z, b["nexus"][0], b["nexus"][1])
				stone = maxf(stone, 1.0 - smoothstep(27.0 * 0.85, 27.0, dn))
				if Util.dist(x, z, b["fountain"][0], b["fountain"][1]) < 9.0:
					stone = 1.0
			img.set_pixel(px, py, Color(lane, river, stone))
	return ImageTexture.create_from_image(img)


func _build_terrain() -> void:
	var n := GRID_N + 1
	var step := SIZE / GRID_N
	var hs := PackedFloat32Array()
	hs.resize(n * n)
	for j in n:
		for i in n:
			hs[j * n + i] = height_at(-SIZE * 0.5 + i * step, -SIZE * 0.5 + j * step)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for j in n:
		for i in n:
			var hl: float = hs[j * n + maxi(i - 1, 0)]
			var hr: float = hs[j * n + mini(i + 1, n - 1)]
			var hd: float = hs[maxi(j - 1, 0) * n + i]
			var hu: float = hs[mini(j + 1, n - 1) * n + i]
			st.set_normal(Vector3(hl - hr, 2.0 * step, hd - hu).normalized())
			st.set_uv(Vector2(float(i) / GRID_N, float(j) / GRID_N))
			st.add_vertex(Vector3(-SIZE * 0.5 + i * step, hs[j * n + i], -SIZE * 0.5 + j * step))
	for j in GRID_N:
		for i in GRID_N:
			var a := j * n + i
			var b := a + 1
			var c := a + n
			var d := c + 1
			# clockwise when seen from above (Godot front face)
			st.add_index(a)
			st.add_index(b)
			st.add_index(c)
			st.add_index(b)
			st.add_index(d)
			st.add_index(c)
	var mesh := st.commit()
	var sh := Shader.new()
	sh.code = TERRAIN_SHADER
	var m := ShaderMaterial.new()
	m.shader = sh
	m.set_shader_parameter("splat", _build_splat())
	m.set_shader_parameter("t_grass", _tex("grass"))
	m.set_shader_parameter("t_dirt", _tex("dirt"))
	m.set_shader_parameter("t_stone", _tex("stone"))
	m.set_shader_parameter("t_sand", _tex("sand"))
	m.set_shader_parameter("t_noise", _tex("noise"))
	m.set_shader_parameter("rep", SIZE / 9.0)
	m.set_shader_parameter("size", SIZE)
	var ground := MeshInstance3D.new()
	ground.mesh = mesh
	ground.material_override = m
	ground.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ground)
	# water strip along the river diagonal (x = z)
	var wsh := Shader.new()
	wsh.code = WATER_SHADER
	var wm := ShaderMaterial.new()
	wm.shader = wsh
	wm.set_shader_parameter("t_noise", _tex("noise"))
	var plane := PlaneMesh.new()
	plane.size = Vector2(14.0, 300.0)
	var water := MeshInstance3D.new()
	water.mesh = plane
	water.material_override = wm
	water.position = Vector3(0.0, -0.32, 0.0)
	water.rotation.y = PI / 4.0
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(water)


func _build_forest() -> void:
	var trees: Array = []
	var rocks: Array = []
	for o in game.obstacles:
		if o["type"] == "tree":
			trees.append(o)
		else:
			rocks.append(o)
	var palette := ["#3f9e4a", "#2f8a46", "#5bb04a", "#2a7a52", "#7aa83a", "#3a8f6a"]
	var trunk_m := StandardMaterial3D.new()
	trunk_m.albedo_texture = _tex("bark")
	trunk_m.albedo_color = Color(0.8, 0.7, 0.6)
	var leaf_m := StandardMaterial3D.new()
	leaf_m.albedo_texture = _tex("leaves")
	leaf_m.vertex_color_use_as_albedo = true
	var trunk_mesh := _cyl(0.25, 0.4, 2.2, 6)
	var crown_mesh := _sph(1.5, 8)
	var cone_mesh := _cyl(0.0, 1.35, 2.6, 7)
	var parts := [[trunk_mesh, trunk_m, 1.1, false], [crown_mesh, leaf_m, 3.1, true], [cone_mesh, leaf_m, 4.2, true]]
	for part in parts:
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.use_colors = part[3]
		mm.mesh = part[0]
		mm.instance_count = trees.size()
		for i in trees.size():
			var o: Dictionary = trees[i]
			var s: float = (float(o["r"]) / 1.4) * (0.9 + float(o["s"]) * 0.5)
			var sy: float = s * (0.9 + float(o["s"]) * 0.4)
			var basis := Basis(Vector3.UP, float(o["s"]) * 6.28).scaled(Vector3(s, sy, s))
			var pos := Vector3(o["x"], height_at(o["x"], o["z"]) + float(part[2]) * sy, o["z"])
			mm.set_instance_transform(i, Transform3D(basis, pos))
			if part[3]:
				var c := Color.html(palette[int(floor(float(o["s"]) * palette.size())) % palette.size()])
				if part[0] == cone_mesh:
					c = c.lightened(0.06)
				mm.set_instance_color(i, c)
		var mmi := MultiMeshInstance3D.new()
		mmi.multimesh = mm
		mmi.material_override = part[1]
		add_child(mmi)
	var rock_m := StandardMaterial3D.new()
	rock_m.albedo_texture = _tex("rock")
	rock_m.vertex_color_use_as_albedo = true
	var rmm := MultiMesh.new()
	rmm.transform_format = MultiMesh.TRANSFORM_3D
	rmm.use_colors = true
	rmm.mesh = _sph(1.0, 5)
	rmm.instance_count = rocks.size() * 2
	var ri := 0
	for o in rocks:
		for k in 2:
			var r: float = o["r"]
			var sv: float = float(o["s"])
			var s := r * (0.55 if k == 1 else 1.0)
			var basis := Basis.from_euler(Vector3(sv * 3.0, sv * 7.0, sv * 2.0)).scaled(Vector3(s, s * (0.7 + sv * 0.5), s))
			var pos := Vector3(o["x"] + (r * 0.6 if k == 1 else 0.0), height_at(o["x"], o["z"]) + s * 0.35, o["z"] + (-r * 0.4 if k == 1 else 0.0))
			rmm.set_instance_transform(ri, Transform3D(basis, pos))
			rmm.set_instance_color(ri, Color.from_hsv(0.08 + sv * 0.05, 0.12, 0.55 + sv * 0.15))
			ri += 1
	var rmi := MultiMeshInstance3D.new()
	rmi.multimesh = rmm
	rmi.material_override = rock_m
	add_child(rmi)


func _build_bases() -> void:
	for b in MapLayout.BASES:
		var team: int = b["team"]
		var tc := "#3d8bff" if team == 0 else "#ff4a4a"
		var f := _pivot(self, Vector3(b["fountain"][0], 0.25, b["fountain"][1]))
		_mi(_cyl(6.0, 6.6, 0.6, 32), _mat("#d9d2c2"), Vector3.ZERO, f)
		_mi(_cyl(5.3, 5.3, 0.1, 32), _mat("#4aa8ff" if team == 0 else "#ff6a5a", 1.0, 0.6, true), Vector3(0, 0.33, 0), f)
		for i in 6:
			var a := i / 6.0 * TAU
			_mi(_cyl(0.35, 0.45, 4.5, 8), _mat("#e6dfcf"), Vector3(cos(a) * 6.3, 2.25, sin(a) * 6.3), f)
			_mi(_sph(0.45, 4), _mat(tc, 1.2), Vector3(cos(a) * 6.3, 4.9, sin(a) * 6.3), f)
	for c in MapLayout.camp_layout():
		var big: bool = c["type"] == "wyrm" or c["type"] == "golem"
		var ring := _mi(_ring_mesh(3.2 if not big else 6.5, 3.6 if not big else 7.2), _mat("#e0c080" if big else "#bfae8a", 0.0, 0.35, true),
			Vector3(c["x"], height_at(c["x"], c["z"]) + 0.05, c["z"]), self)
		ring.scale = Vector3(1, 0.05, 1)


func _build_overlays() -> void:
	aim_root = _pivot(self, Vector3.ZERO)
	aim_ring = _mi(_ring_mesh(0.95, 1.0), _fx_mat(Color.html("#9fd8ff"), 0.6), Vector3.ZERO, aim_root)
	aim_ring.scale = Vector3(1, 0.02, 1)
	aim_arrow = _mi(_box(1.0, 0.02, 1.0), _fx_mat(Color.html("#9fd8ff"), 0.35), Vector3.ZERO, aim_root)
	aim_spot = _mi(_disc_mesh(), _fx_mat(Color.html("#9fd8ff"), 0.45), Vector3.ZERO, aim_root)
	aim_root.visible = false
	sel_ring = _mi(_ring_mesh(1.0, 1.2), _fx_mat(Color.html("#5affb0"), 0.8), Vector3.ZERO, self)
	sel_ring.scale = Vector3(1, 0.05, 1)
	target_ring = _mi(_ring_mesh(1.0, 1.2), _fx_mat(Color.html("#ff4a4a"), 0.9), Vector3.ZERO, self)


# ------------------------------------------------------------------ models
func _humanoid(prim: String, sec: String, acc: String, skin: String, bulk: float = 1.0, hip: float = 1.0) -> Dictionary:
	var root := Node3D.new()
	var body := _pivot(root, Vector3(0, hip, 0))
	var P := {"body": body, "y0": hip, "type": "humanoid"}
	var prim_m := _mat(prim, 0.0, 1.0, false, 0.3)
	var sec_m := _mat(sec)
	for side in [-1.0, 1.0]:
		var leg := _pivot(body, Vector3(side * 0.22 * bulk, 0, 0))
		_mi(_cap(0.13 * bulk, 0.55), sec_m, Vector3(0, -0.42, 0), leg)
		_mi(_box(0.26 * bulk, 0.16, 0.4), _mat("#3a2c22"), Vector3(0, -0.86, 0.06), leg)
		P["legL" if side < 0 else "legR"] = leg
	var torso := _pivot(body, Vector3(0, 0.1, 0))
	P["torso"] = torso
	_mi(_cyl(0.34 * bulk, 0.28 * bulk, 0.75), prim_m, Vector3(0, 0.4, 0), torso)
	_mi(_cyl(0.3 * bulk, 0.3 * bulk, 0.14), _mat("#4a3520"), Vector3(0, 0.06, 0), torso)
	_mi(_box(0.12, 0.1, 0.06), _mat(acc, 0.4), Vector3(0, 0.06, 0.3 * bulk), torso)
	var head := _pivot(torso, Vector3(0, 0.98, 0))
	P["head"] = head
	_mi(_sph(0.25), _mat(skin), Vector3(0, 0.08, 0), head)
	_mi(_sph(0.035, 6), _mat("#1a1a2a"), Vector3(-0.09, 0.12, 0.22), head)
	_mi(_sph(0.035, 6), _mat("#1a1a2a"), Vector3(0.09, 0.12, 0.22), head)
	for side in [-1.0, 1.0]:
		var arm := _pivot(torso, Vector3(side * 0.44 * bulk, 0.68, 0))
		_mi(_cap(0.1 * bulk, 0.42), prim_m, Vector3(0, -0.28, 0), arm)
		_mi(_sph(0.11 * bulk, 8), _mat(skin), Vector3(0, -0.6, 0), arm)
		P["armL" if side < 0 else "armR"] = arm
		P["handL" if side < 0 else "handR"] = _pivot(arm, Vector3(0, -0.62, 0.02))
	P["root"] = root
	return P


func _build_hero(def: Dictionary) -> Dictionary:
	var c: Dictionary = def["colors"]
	var model: String = def["model"]
	var bulk := 1.35 if model == "tank" else (1.25 if model in ["brute", "dwarf"] else 1.0)
	var P := _humanoid(c["primary"], c["secondary"], c["accent"], c["skin"], bulk)
	var acc := _mat(c["accent"], 0.8)
	var steel := _mat("#d8dde6", 0.15, 1.0, false, 0.8)
	match model:
		"knight":
			var sw := _pivot(P["handR"], Vector3.ZERO)
			_mi(_box(0.5, 0.08, 0.1), _mat(c["primary"], 0.0, 1.0, false, 0.8), Vector3(0, 0, 0.3), sw)
			_mi(_box(0.12, 0.04, 1.4), _mat("#fff6da", 0.3), Vector3(0, 0, 1.0), sw)
			sw.rotation.x = -0.4
			_mi(_cyl(0.27, 0.28, 0.3, 12), _mat(c["primary"], 0.0, 1.0, false, 0.8), Vector3(0, 0.18, 0), P["head"])
			P["cape"] = _mi(_box(0.7, 1.1, 0.04), _mat(c["secondary"]), Vector3(0, 0.15, -0.32), P["torso"])
		"mage", "druid":
			_mi(_cyl(0.0, 0.55, 1.2, 12), _mat(c["primary"]), Vector3(0, -0.45, 0), P["body"])
			var hat_col: String = c["primary"] if model == "mage" else c["secondary"]
			_mi(_cyl(0.0, 0.32, 0.8, 12), _mat(hat_col), Vector3(0, 0.55, 0), P["head"])
			var staff := _pivot(P["handR"], Vector3.ZERO)
			_mi(_cyl(0.04, 0.05, 2.0, 6), _mat("#5a3a20"), Vector3(0, 0.4, 0), staff)
			P["orb"] = _mi(_sph(0.16), acc, Vector3(0, 1.45, 0), staff)
			staff.rotation.x = 0.2
			P["float"] = model == "mage"
		"tank":
			var sh := _pivot(P["handL"], Vector3(0, 0, 0.2))
			_mi(_box(0.95, 1.4, 0.12), _mat(c["secondary"], 0.0, 1.0, false, 0.6), Vector3(0, 0.2, 0.08), sh)
			_mi(_box(0.3, 0.06, 0.05), acc, Vector3(0, 0.12, 0.27), P["head"])
			var mace := _pivot(P["handR"], Vector3.ZERO)
			_mi(_box(0.1, 0.1, 0.9), _mat("#5a4a3a"), Vector3(0, 0, 0.45), mace)
			_mi(_sph(0.2, 6), steel, Vector3(0, 0, 0.95), mace)
		"rogue":
			for hand in ["handL", "handR"]:
				var dg := _pivot(P[hand], Vector3.ZERO)
				_mi(_box(0.06, 0.03, 0.7), _mat("#e8d8ff", 0.5), Vector3(0, 0, 0.4), dg)
			_mi(_cyl(0.0, 0.32, 0.6, 10), _mat(c["primary"]), Vector3(0, 0.3, -0.03), P["head"])
		"archer":
			var bow := _pivot(P["handL"], Vector3.ZERO)
			var arc := _mi(_ring_mesh(0.62, 0.68), _mat("#8a5a2a"), Vector3(0, 0, 0.1), bow)
			arc.rotation.z = PI / 2.0
			arc.scale = Vector3(1, 0.5, 1)
			_mi(_cyl(0.0, 0.3, 0.6, 10), _mat(c["primary"]), Vector3(0, 0.35, 0), P["head"])
		"brute":
			var axe := _pivot(P["handR"], Vector3.ZERO)
			_mi(_box(0.08, 0.08, 1.2), _mat("#5a3a20"), Vector3(0, 0, 0.55), axe)
			_mi(_box(0.06, 0.5, 0.4), steel, Vector3(0, 0.15, 1.05), axe)
			for s in [-1.0, 1.0]:
				_mi(_cyl(0.0, 0.07, 0.35, 6), _mat("#efe6d0"), Vector3(s * 0.08, 0.0, 0.2), P["head"])
		"dwarf":
			var hm := _pivot(P["handR"], Vector3.ZERO)
			_mi(_box(0.08, 0.08, 1.0), _mat("#5a3a20"), Vector3(0, 0, 0.45), hm)
			_mi(_box(0.5, 0.35, 0.35), steel, Vector3(0, 0, 1.0), hm)
			_mi(_box(0.36, 0.4, 0.2), _mat("#a0522d"), Vector3(0, -0.15, 0.18), P["head"])
		"gunner":
			var gun := _pivot(P["handR"], Vector3.ZERO)
			_mi(_box(0.12, 0.15, 0.5), _mat("#5a3a20"), Vector3(0, 0, 0.1), gun)
			var barrel := _mi(_cyl(0.05, 0.05, 0.9, 8), steel, Vector3(0, 0.03, 0.7), gun)
			barrel.rotation.x = PI / 2.0
			_mi(_cyl(0.3, 0.3, 0.06, 16), _mat(c["secondary"]), Vector3(0, 0.28, 0), P["head"])
	P["root"].scale = Vector3.ONE * 1.35
	return P


func _build_minion(type: String, team: int, super_m: bool) -> Dictionary:
	var tc := "#4a8fe8" if team == 0 else "#e04a4a"
	var dark := "#2a4a7a" if team == 0 else "#7a2a2a"
	var P: Dictionary
	if type == "siege":
		var root := Node3D.new()
		var body := _pivot(root, Vector3(0, 0.6, 0))
		_mi(_box(1.4, 0.7, 1.8), _mat("#6a4a2a"), Vector3.ZERO, body)
		var cannon := _mi(_cyl(0.22, 0.28, 1.4, 10), _mat("#333333", 0.0, 1.0, false, 0.6), Vector3(0, 0.5, 0.4), body)
		cannon.rotation.x = 1.2
		_mi(_box(1.5, 0.2, 0.2), _mat(tc, 0.5), Vector3(0, 0.4, -0.8), body)
		for s in [-1.0, 1.0]:
			for zz in [-0.6, 0.6]:
				var wheel := _mi(_cyl(0.35, 0.35, 0.15, 12), _mat("#3a2a1a"), Vector3(s * 0.75, -0.25, zz), body)
				wheel.rotation.z = PI / 2.0
		P = {"root": root, "body": body, "type": "cart"}
	else:
		P = _humanoid(tc, dark, tc, "#d9b08c", 1.0)
		if type == "caster":
			P["orb"] = _mi(_sph(0.15), _mat(tc, 1.5), Vector3(0, 0, 0.2), P["handR"])
		else:
			var sw := _pivot(P["handR"], Vector3.ZERO)
			_mi(_box(0.06, 0.04, 0.8), _mat("#cccccc", 0.0, 1.0, false, 0.7), Vector3(0, 0, 0.45), sw)
	P["root"].scale = Vector3.ONE * (1.2 * (1.25 if super_m else 1.0) * (0.75 if type != "siege" else 1.0))
	return P


func _build_tower(team: int, is_nexus: bool) -> Dictionary:
	var tc := "#5ab4ff" if team == 0 else "#ff5a5a"
	var root := Node3D.new()
	var stone := _mat("#bdb6a6")
	if is_nexus:
		_mi(_cyl(3.6, 4.2, 1.2, 8), stone, Vector3(0, 0.6, 0), root)
		_mi(_cyl(2.0, 3.0, 2.5, 8), stone, Vector3(0, 2.2, 0), root)
		var core := _mi(_sph(1.6, 4), _mat(tc, 2.0), Vector3(0, 5.5, 0), root)
		var shards := _pivot(root, Vector3(0, 5.0, 0))
		for i in 5:
			var a := i / 5.0 * TAU
			_mi(_box(0.4, 1.6, 0.4), _mat(tc, 1.2), Vector3(cos(a) * 2.6, 0, sin(a) * 2.6), shards)
		return {"root": root, "core": core, "shards": shards, "type": "nexus"}
	_mi(_cyl(1.6, 1.9, 1.0, 8), stone, Vector3(0, 0.5, 0), root)
	_mi(_cyl(0.9, 1.3, 5.0, 8), stone, Vector3(0, 3.5, 0), root)
	_mi(_cyl(1.3, 1.0, 0.6, 8), _mat(tc, 0.3), Vector3(0, 6.1, 0), root)
	var crystal := _mi(_sph(0.7, 4), _mat(tc, 2.0), Vector3(0, 7.0, 0), root)
	crystal.scale = Vector3(1, 1.6, 1)
	var ring := _mi(_ring_mesh(0.95, 1.1), _mat(tc, 1.5), Vector3(0, 7.0, 0), root)
	return {"root": root, "crystal": crystal, "ring": ring, "type": "tower"}


func _build_monster(type: String) -> Dictionary:
	var root := Node3D.new()
	match type:
		"ember", "frost":
			var col := "#ff7a2a" if type == "ember" else "#8fe0ff"
			var body := _pivot(root, Vector3(0, 1.8, 0))
			_mi(_sph(0.9, 6), _mat(col, 2.0), Vector3.ZERO, body)
			for i in 4:
				var a := i / 4.0 * TAU
				_mi(_sph(0.3, 4), _mat(col, 1.0, 0.8), Vector3(cos(a) * 1.3, 0, sin(a) * 1.3), body)
			return {"root": root, "body": body, "type": "floater"}
		"wolf", "beetle":
			var col := "#6a6460" if type == "wolf" else "#4ac0b0"
			var s := 0.8 if type == "wolf" else 0.9
			var body := _pivot(root, Vector3(0, 0.8 * s, 0))
			_mi(_box(0.8 * s, 0.6 * s, 1.5 * s), _mat(col, 0.0 if type == "wolf" else 0.3), Vector3.ZERO, body)
			var head := _pivot(body, Vector3(0, 0.15 * s, 0.8 * s))
			_mi(_box(0.5 * s, 0.45 * s, 0.6 * s), _mat(col), Vector3(0, 0, 0.2 * s), head)
			_mi(_sph(0.06, 6), _mat("#ffcc33", 2.0), Vector3(0.12 * s, 0.1 * s, 0.5 * s), head)
			_mi(_sph(0.06, 6), _mat("#ffcc33", 2.0), Vector3(-0.12 * s, 0.1 * s, 0.5 * s), head)
			var legs: Array = []
			for lx in [-0.3, 0.3]:
				for lz in [-0.5, 0.5]:
					var leg := _pivot(body, Vector3(lx * s, -0.2 * s, lz * s))
					_mi(_box(0.15 * s, 0.6 * s, 0.15 * s), _mat(col), Vector3(0, -0.3 * s, 0), leg)
					legs.append(leg)
			return {"root": root, "body": body, "head": head, "legs": legs, "y0": 0.8 * s, "type": "quad"}
		"golem":
			var P := _humanoid("#8a8478", "#5a5448", "#6aff9a", "#9a9488", 1.6, 1.3)
			P["root"].scale = Vector3.ONE * 2.0
			return P
		"wyrm":
			var segs: Array = []
			var body := _pivot(root, Vector3(0, 2.2, 0))
			for i in 6:
				segs.append(_mi(_sph(1.4 - i * 0.18, 8), _mat("#8a2a4a" if i % 2 == 0 else "#a83a5a", 0.2), Vector3(0, 0, -i * 1.3), body))
			var head := _pivot(body, Vector3(0, 0.6, 1.4))
			_mi(_box(1.2, 0.9, 1.6), _mat("#9a2a4a"), Vector3(0, 0, 0.5), head)
			_mi(_sph(0.15, 6), _mat("#ffd040", 3.0), Vector3(0.35, 0.25, 1.2), head)
			_mi(_sph(0.15, 6), _mat("#ffd040", 3.0), Vector3(-0.35, 0.25, 1.2), head)
			var wing_l := _pivot(body, Vector3(-1.0, 0.8, -1.0))
			_mi(_box(3.5, 0.1, 2.0), _mat("#5a1a3a", 0.0, 0.9), Vector3(-1.75, 0, 0), wing_l)
			var wing_r := _pivot(body, Vector3(1.0, 0.8, -1.0))
			_mi(_box(3.5, 0.1, 2.0), _mat("#5a1a3a", 0.0, 0.9), Vector3(1.75, 0, 0), wing_r)
			return {"root": root, "segs": segs, "head": head, "wingL": wing_l, "wingR": wing_r, "type": "wyrm"}
	_mi(_sph(1.0), _mat("#888888"), Vector3(0, 1, 0), root)
	return {"root": root, "type": "none"}


func _ensure_unit(u) -> Dictionary:
	if units_v.has(u.id):
		return units_v[u.id]
	var P: Dictionary
	match String(u.kind):
		"hero":
			P = _build_hero(u.def)
		"minion":
			P = _build_minion(u.minion_type, u.team, u.super_minion)
		"tower":
			P = _build_tower(u.team, false)
		"nexus":
			P = _build_tower(u.team, true)
		_:
			P = _build_monster(u.monster_type)
	var holder := Node3D.new()
	add_child(holder)
	holder.add_child(P["root"])
	holder.position = Vector3(u.x, height_at(u.x, u.z), u.z)
	holder.rotation.y = u.face
	var v := {"holder": holder, "P": P, "phase": randf() * 6.0, "death_t": 0.0, "stealth": false, "label": null, "lv": 0,
		"scale0": (P["root"] as Node3D).scale}
	if u.kind == "hero":
		var ring := _mi(_ring_mesh(0.9, 1.05), _fx_mat(Color.html("#4aa8ff" if u.team == 0 else "#ff4a4a"), 0.7), Vector3(0, 0.06, 0), holder)
		ring.scale = Vector3(1, 0.05, 1)
		var lb := Label3D.new()
		lb.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lb.no_depth_test = true
		lb.font_size = 40
		lb.pixel_size = 0.012
		lb.outline_size = 8
		lb.modulate = Color.html("#9fd0ff" if u.team == 0 else "#ffa0a0")
		if u.is_player:
			lb.modulate = Color.html("#8affb8")
		lb.position = Vector3(0, 4.6, 0)
		lb.text = "1 %s" % u.name
		holder.add_child(lb)
		v["label"] = lb
	# health bar (faces the camera every frame)
	var bar := Node3D.new()
	holder.add_child(bar)
	var w := 2.4 if u.kind == "hero" else (4.0 if u.kind == "tower" or u.kind == "nexus" else (2.4 if u.kind == "monster" else 1.4))
	var hh := 0.26 if u.kind == "hero" else 0.16
	var hgt := 2.2
	match String(u.kind):
		"tower":
			hgt = 9.5
		"nexus":
			hgt = 11.0
		"hero":
			hgt = 3.9
		"monster":
			hgt = 6.0 if (u.monster_type == "wyrm" or u.monster_type == "golem") else 3.0
	bar.position = Vector3(0, hgt, 0)
	var bg := _bar_quad(bar, Color.html("#141414"), w + 0.12, hh + 0.1, 10)
	var fg := _bar_quad(bar, Color.WHITE, w, hh, 11)
	var mp: MeshInstance3D = null
	if u.kind == "hero":
		mp = _bar_quad(bar, Color.html("#4ab8ff"), w, 0.09, 12)
		mp.position.y = -0.22
	v["bar"] = bar
	v["bar_bg"] = bg
	v["bar_fg"] = fg
	v["bar_mp"] = mp
	v["bar_w"] = w
	units_v[u.id] = v
	return v


func _bar_quad(parent: Node3D, c: Color, w: float, h: float, prio: int) -> MeshInstance3D:
	var q := QuadMesh.new()
	q.size = Vector2(1, 1)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.no_depth_test = true
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.render_priority = prio
	m.albedo_color = c
	var mi := _mi(q, m, Vector3(0, 0, 0.01 * (prio - 10)), parent)
	mi.scale = Vector3(w, h, 1)
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


func _remove_unit(id: int) -> void:
	var v: Dictionary = units_v[id]
	(v["holder"] as Node3D).queue_free()
	units_v.erase(id)


func _set_transparency(n: Node, t: float) -> void:
	if n is GeometryInstance3D:
		var _c101: GeometryInstance3D = n
		_c101.transparency = t
	for c in n.get_children():
		_set_transparency(c, t)


# ------------------------------------------------------------------ per frame
func render_frame(dt: float, alpha: float) -> void:
	if game == null:
		return
	var seen := {}
	var cam_basis := camera.global_transform.basis
	var me = game.player
	for u in game.units:
		seen[u.id] = true
		var v := _ensure_unit(u)
		var holder: Node3D = v["holder"]
		var x: float = lerpf(u.px, u.x, alpha)
		var z: float = lerpf(u.pz, u.z, alpha)
		var near: bool = u == me or (x - focus.x) * (x - focus.x) + (z - focus.z) * (z - focus.z) < VIEW_R2
		holder.visible = near and not (u.kind == "hero" and not u.alive and float(v["death_t"]) > 2.5)
		if not near:
			continue
		var gy := height_at(x, z)
		holder.position = Vector3(x, gy + u.y, z)
		if not u.is_static:
			holder.rotation.y = holder.rotation.y + Util.ang_diff(u.face, holder.rotation.y) * minf(1.0, dt * 14.0)
		_animate(u, v, dt)
		# stealth visuals
		var stealth: bool = u.is_untargetable()
		if stealth != v["stealth"]:
			v["stealth"] = stealth
			var tr := 0.0
			if stealth:
				tr = 0.65 if u.team == me.team else 0.92
			_set_transparency(holder, tr)
		# enlarge (Grak ult)
		var target_scale := 1.0
		for b in u.buffs:
			if b.has("enlarge"):
				target_scale = float(b["enlarge"])
		var root: Node3D = v["P"]["root"]
		var s0: Vector3 = v["scale0"]
		var cur_k := root.scale.x / s0.x
		root.scale = s0 * (cur_k + (target_scale - cur_k) * minf(1.0, dt * 6.0))
		# health bar
		var bar: Node3D = v["bar"]
		var show_bar: bool = u.alive and (u.kind != "monster" or u.hp < float(u.stats["hp"])) and not (stealth and u.team != me.team)
		bar.visible = show_bar
		if show_bar:
			bar.global_transform.basis = cam_basis
			var w: float = v["bar_w"]
			var pct := clampf(u.hp / float(u.stats["hp"]), 0.0, 1.0)
			var fg: MeshInstance3D = v["bar_fg"]
			fg.scale = Vector3(maxf(0.001, w * pct), fg.scale.y, 1)
			fg.position.x = -w * (1.0 - pct) * 0.5
			var col := Color.html("#ff4040")
			if u == me:
				col = Color.html("#4aff7a")
			elif u.team == me.team:
				col = Color.html("#3d9cff")
			elif u.team == 2:
				col = Color.html("#e8c04a")
			var _c102: StandardMaterial3D = fg.material_override
			_c102.albedo_color = col
			var mpq = v["bar_mp"]
			if mpq != null:
				var sh: float = u.shield_total()
				var mp := 0.0
				if sh > 0.0:
					mp = minf(1.0, sh / float(u.stats["hp"]) * 3.0)
				elif float(u.stats["mana"]) > 0.0:
					mp = u.mana / float(u.stats["mana"])
				mpq.scale = Vector3(maxf(0.001, w * mp), mpq.scale.y, 1)
				mpq.position.x = -w * (1.0 - mp) * 0.5
				var _c103: StandardMaterial3D = mpq.material_override
				_c103.albedo_color = Color.WHITE if sh > 0.0 else Color.html("#4ab8ff")
		var lb = v["label"]
		if lb != null:
			lb.visible = u.alive and not (stealth and u.team != me.team)
			if int(v["lv"]) != u.level:
				v["lv"] = u.level
				lb.text = "%d %s" % [u.level, u.name]
	for id in units_v.keys():
		if not seen.has(id):
			_remove_unit(id)
	_render_projectiles(alpha)
	# player ring + target ring
	var pv = units_v.get(me.id, null)
	if pv != null:
		var ppos: Vector3 = (pv["holder"] as Node3D).position
		sel_ring.visible = me.alive
		sel_ring.position = ppos + Vector3(0, 0.08, 0)
		sel_ring.rotation.y += dt
		var t = me.target
		var tv = units_v.get(t.id, null) if (t != null and t.alive) else null
		target_ring.visible = tv != null
		if tv != null:
			var sr: float = t.radius + 0.6
			target_ring.position = (tv["holder"] as Node3D).position + Vector3(0, 0.1, 0)
			target_ring.scale = Vector3(sr, 0.05, sr)
	# camera follow
	var fx := focus.x
	var fz := focus.z
	if cam_free != null:
		fx = cam_free.x
		fz = cam_free.y
	elif pv != null:
		fx = (pv["holder"] as Node3D).position.x
		fz = (pv["holder"] as Node3D).position.z
	focus.x += (fx - focus.x) * minf(1.0, dt * 8.0)
	focus.z += (fz - focus.z) * minf(1.0, dt * 8.0)
	focus.y = height_at(focus.x, focus.z)
	var vp := get_viewport().get_visible_rect().size
	camera.fov = 60.0 if vp.x < vp.y else 42.0
	var cpos := focus + CAM_OFFSET * cam_zoom
	if shake > 0.01:
		cpos.x += (randf() - 0.5) * shake
		cpos.y += (randf() - 0.5) * shake
		shake *= pow(0.02, dt)
	camera.position = cpos
	camera.look_at(Vector3(focus.x, focus.y, focus.z - 1.5), Vector3.UP)


func _render_projectiles(alpha: float) -> void:
	var seen := {}
	for p in game.projectiles:
		if not p.alive:
			continue
		seen[p.id] = true
		var n: Node3D = projs_v.get(p.id, null)
		if n == null:
			n = _make_projectile(p)
			add_child(n)
			projs_v[p.id] = n
		var x: float = lerpf(p.px, p.x, alpha)
		var z: float = lerpf(p.pz, p.z, alpha)
		var y := p.y
		if p.homing != null:
			y = maxf(1.2, p.y * minf(1.0, Vector2(p.homing.x - p.x, p.homing.z - p.z).length() / 6.0))
		n.position = Vector3(x, height_at(x, z) + y, z)
		if p.has_dir:
			n.rotation.y = atan2(p.dx, p.dz)
		if p.visual == "hammer":
			n.rotation.x += 0.3
	for id in projs_v.keys():
		if not seen.has(id):
			(projs_v[id] as Node3D).queue_free()
			projs_v.erase(id)


func _make_projectile(p) -> Node3D:
	var g := Node3D.new()
	var c := Color.html(p.color)
	var s: float = p.size
	match String(p.visual):
		"arrow", "bigArrow":
			var L := 3.0 if p.visual == "bigArrow" else 1.2
			_mi(_box(0.08 * s * 2.0, 0.08 * s * 2.0, L), _mat("#f4e8c8"), Vector3.ZERO, g)
			_mi(_sph(0.35 * s * 2.0, 8), _fx_mat(c, 0.4), Vector3(0, 0, L * 0.5), g)
		"hammer":
			_mi(_box(0.7, 0.5, 0.5), _mat("#8a8f9a", 0.0, 1.0, false, 0.8), Vector3.ZERO, g)
			_mi(_sph(0.7, 8), _fx_mat(c, 0.4), Vector3.ZERO, g)
		"cannon":
			_mi(_sph(0.3, 8), _mat("#333333"), Vector3.ZERO, g)
		"tower":
			_mi(_sph(0.45, 10), _mat(p.color, 2.0), Vector3.ZERO, g)
			_mi(_sph(0.9, 10), _fx_mat(c, 0.35), Vector3.ZERO, g)
		_:
			var k := maxf(1.0, s * 1.6)
			_mi(_sph(0.22 * k, 8), _mat("#ffffff", 1.5), Vector3.ZERO, g)
			_mi(_sph(0.45 * k, 8), _fx_mat(c, 0.55), Vector3.ZERO, g)
	return g


func _animate(u, v: Dictionary, dt: float) -> void:
	var P: Dictionary = v["P"]
	var root: Node3D = P["root"]
	var typ: String = P["type"]
	if not u.alive:
		v["death_t"] = float(v["death_t"]) + dt
		var dtm: float = v["death_t"]
		if typ == "tower" or typ == "nexus":
			root.position.y = maxf(-6.0, -dtm * 4.0)
			root.rotation.z = minf(0.3, dtm * 0.3)
		else:
			root.rotation.x = -minf(PI / 2.0, dtm * 5.0)
			root.position.y = -maxf(0.0, dtm - 0.8) * 1.2
		return
	if float(v["death_t"]) > 0.0:
		v["death_t"] = 0.0
		root.rotation = Vector3.ZERO
		root.position.y = 0.0
	var t: float = game.time
	if typ == "tower":
		var _n1: Node3D = P["crystal"]
		_n1.rotation.y += dt * 1.2
		var _n2: Node3D = P["crystal"]
		_n2.position.y = 7.0 + sin(t * 2.0 + u.id) * 0.25
		var _n3: Node3D = P["ring"]
		_n3.rotation.x += dt * 2.0
		return
	if typ == "nexus":
		var _n4: Node3D = P["core"]
		_n4.rotation.y += dt * 0.6
		var _n5: Node3D = P["shards"]
		_n5.rotation.y -= dt * 0.8
		var _n6: Node3D = P["core"]
		_n6.position.y = 5.5 + sin(t * 1.5) * 0.3
		return
	var moving: bool = u.moving and not u.is_stunned()
	var ms: float = float(u.stats["ms"]) * u.slow_mult()
	v["phase"] = float(v["phase"]) + (dt * ms * 1.5 if moving else dt * 1.2)
	var ph: float = v["phase"]
	var sw := sin(ph) if moving else 0.0
	var atk_t: float = u.anim_attack if u.anim_attack > 0.0 else 9.0
	var atk_k := sin(atk_t / 0.45 * PI) if atk_t < 0.45 else 0.0
	var cast_t: float = u.anim_cast if u.anim_cast > 0.0 else 9.0
	var cast_k := sin(cast_t / 0.5 * PI) if cast_t < 0.5 else 0.0
	match typ:
		"humanoid":
			var body: Node3D = P["body"]
			var bob := absf(cos(ph)) * 0.08 if moving else sin(t * 2.0 + u.id) * 0.02
			if P.get("float", false):
				body.position.y = 1.12 + sin(t * 2.2 + u.id) * 0.08
			else:
				body.position.y = float(P["y0"]) + bob
			var _n7: Node3D = P["legL"]
			_n7.rotation.x = sw * 0.7
			var _n8: Node3D = P["legR"]
			_n8.rotation.x = -sw * 0.7
			var _n9: Node3D = P["torso"]
			_n9.rotation.x = 0.12 if moving else 0.0
			var _n10: Node3D = P["torso"]
			_n10.rotation.y = -atk_k * 0.5
			var arm_l: Node3D = P["armL"]
			var arm_r: Node3D = P["armR"]
			arm_l.rotation.x = -sw * 0.6 - cast_k * 2.4
			arm_r.rotation.x = sw * 0.6 - atk_k * 2.2 - cast_k * 2.6
			arm_r.rotation.z = -atk_k * 0.4
			if P.has("cape"):
				var _n11: Node3D = P["cape"]
				_n11.rotation.x = 0.15 + (0.4 + sin(t * 10.0) * 0.08 if moving else sin(t * 2.0) * 0.04)
			if P.has("orb"):
				var _n12: Node3D = P["orb"]
				_n12.scale = Vector3.ONE * (1.0 + sin(t * 5.0) * 0.15 + cast_k * 0.8)
			var _n13: Node3D = P["head"]
			_n13.rotation.z = sin(t * 8.0) * 0.25 if u.is_stunned() else 0.0
			if u.kind == "hero" and u.recall > 0.0:
				arm_l.rotation.x = -1.2
				arm_r.rotation.x = -1.2
		"quad":
			var _n14: Node3D = P["body"]
			_n14.position.y = float(P["y0"]) + (absf(sin(ph)) * 0.08 if moving else 0.0)
			var legs: Array = P["legs"]
			for i in legs.size():
				var _n15: Node3D = legs[i]
				_n15.rotation.x = sin(ph + (i % 2) * PI) * (0.6 if moving else 0.0)
			var _n16: Node3D = P["head"]
			_n16.rotation.x = -atk_k * 0.6
		"floater":
			var body: Node3D = P["body"]
			body.position.y = 1.8 + sin(t * 2.0 + u.id) * 0.25
			body.rotation.y += dt * (1.0 + atk_k * 6.0)
			body.scale = Vector3.ONE * (1.0 + atk_k * 0.2)
		"wyrm":
			var segs: Array = P["segs"]
			for i in segs.size():
				var sg: Node3D = segs[i]
				sg.position.x = sin(t * 2.0 - i * 0.7) * 0.4 * i * 0.3
				sg.position.y = sin(t * 1.5 - i * 0.5) * 0.2
			var _n17: Node3D = P["wingL"]
			_n17.rotation.z = sin(t * 3.0) * 0.3 + 0.1
			var _n18: Node3D = P["wingR"]
			_n18.rotation.z = -sin(t * 3.0) * 0.3 - 0.1
			var _n19: Node3D = P["head"]
			_n19.rotation.x = -atk_k * 0.5 + sin(t) * 0.05
		"cart":
			var _n20: Node3D = P["body"]
			_n20.rotation.x = atk_k * -0.15


# ------------------------------------------------------------------ vfx
## CPUParticles3D one-shot burst.
func burst(pos: Vector3, c: Color, amount: int, speed: float, size: float, life: float, spread: float = 0.3, grav: float = -6.0) -> void:
	var p := CPUParticles3D.new()
	p.one_shot = true
	p.explosiveness = 1.0
	p.amount = maxi(1, amount)
	p.lifetime = life
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = maxf(0.05, spread * 0.5)
	p.direction = Vector3.UP
	p.spread = 180.0
	p.initial_velocity_min = speed * 0.4
	p.initial_velocity_max = speed
	p.gravity = Vector3(0, grav, 0)
	p.scale_amount_min = size * 0.6
	p.scale_amount_max = size
	var q := QuadMesh.new()
	q.size = Vector2(0.4, 0.4)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	m.vertex_color_use_as_albedo = true
	var tex := _tex("particle")
	if tex != null:
		m.albedo_texture = tex
	q.material = m
	p.mesh = q
	var grad := Gradient.new()
	grad.set_color(0, c)
	grad.set_color(1, Color(c.r, c.g, c.b, 0.0))
	p.color_ramp = grad
	p.position = pos
	add_child(p)
	p.emitting = true
	get_tree().create_timer(life + 0.3).timeout.connect(p.queue_free)


## Flat expanding/fading disc or ring on the ground.
func decal(x: float, z: float, radius: float, c: Color, dur: float, ring: bool = false, hold: bool = false, op: float = 0.8) -> MeshInstance3D:
	var mesh: Mesh = _ring_mesh(0.85, 1.0) if ring else _disc_mesh()
	var m := _fx_mat(c, op)
	var d := _mi(mesh, m, Vector3(x, height_at(x, z) + 0.12, z), self)
	d.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var r := maxf(0.1, radius)
	var tw := create_tween()
	if hold:
		d.scale = Vector3(r, 0.05 if ring else 1.0, r)
		tw.tween_property(m, "albedo_color:a", op * 0.5, dur)
	else:
		d.scale = Vector3(r * 0.3, 0.05 if ring else 1.0, r * 0.3)
		tw.set_parallel(true)
		tw.tween_property(d, "scale", Vector3(r, d.scale.y, r), dur * 0.6)
		tw.tween_property(m, "albedo_color:a", 0.0, dur)
		tw.set_parallel(false)
	tw.tween_callback(d.queue_free)
	return d


func _follow(u, mesh: Mesh, c: Color, dur: float, y_off: float, op: float, scale: Vector3) -> void:
	var v = units_v.get(u.id, null)
	if v == null:
		return
	var m := _fx_mat(c, op)
	var mi := _mi(mesh, m, Vector3(0, y_off, 0), v["holder"])
	mi.scale = scale
	var tw := create_tween()
	tw.tween_interval(maxf(0.0, dur - 0.3))
	tw.tween_property(m, "albedo_color:a", 0.0, 0.3)
	tw.tween_callback(mi.queue_free)


func _beam(a: Vector3, b: Vector3, c: Color, dur: float, width: float) -> void:
	var len := a.distance_to(b)
	if len < 0.01:
		return
	var m := _fx_mat(c, 0.9)
	var mi := _mi(_cyl(width, width, 1.0, 6), m, (a + b) * 0.5, self)
	mi.look_at_from_position((a + b) * 0.5, b, Vector3.UP if absf((b - a).normalized().y) < 0.99 else Vector3.RIGHT)
	mi.rotate_object_local(Vector3.RIGHT, PI / 2.0)
	mi.scale = Vector3(1, len, 1)
	var tw := create_tween()
	tw.tween_property(m, "albedo_color:a", 0.0, dur)
	tw.tween_callback(mi.queue_free)


func handle_vfx(e: Dictionary) -> void:
	var c := Color.html(e.get("color", "#ffffff"))
	var typ: String = e["type"]
	var x: float = e.get("x", 0.0)
	var z: float = e.get("z", 0.0)
	var radius: float = e.get("radius", 1.0)
	var y0 := height_at(x, z)
	match typ:
		"hit":
			var small: bool = e.get("small", false)
			burst(Vector3(x, y0 + 1.1, z), c, 3 if small else 7, 4.0, 0.5 if small else 0.8, 0.3, 0.3)
		"ring":
			decal(x, z, radius, c, float(e.get("dur", 0.5)), true)
		"slash":
			decal(x, z, radius, c, 0.3, true, false, 0.85)
			burst(Vector3(x, y0 + 1.0, z), c, 14, 6.0, 0.6, 0.35, radius * 0.5, 0.0)
		"explosion", "frost", "quake":
			decal(x, z, radius * 1.1, c, 0.55, false, false, 0.7)
			decal(x, z, radius * 1.2, c, 0.45, true)
			burst(Vector3(x, y0 + 0.5, z), c, int(minf(60.0, 12.0 + radius * 8.0)), 5.0 if typ == "quake" else 7.0, 1.2, 0.7, radius)
			if typ == "frost":
				burst(Vector3(x, y0 + 0.3, z), Color.WHITE, 20, 2.0, 0.6, 1.0, radius * 1.5, -1.0)
			if typ == "quake":
				burst(Vector3(x, y0 + 0.2, z), Color.html("#a08060"), 30, 6.0, 1.0, 0.8, radius * 1.2, -14.0)
		"telegraph":
			decal(x, z, radius, c, float(e.get("dur", 0.5)), true, true, 0.7)
			decal(x, z, radius, c, float(e.get("dur", 0.5)), false, true, 0.25)
		"zone", "sanctuary", "bloom", "heal", "smoke", "vortex":
			var dur: float = e.get("dur", 1.2 if typ == "sanctuary" else (0.9 if typ == "bloom" else 0.8))
			decal(x, z, radius, c, dur, false, typ == "zone" or typ == "vortex", 0.5)
			var is_smoke := typ == "smoke"
			burst(Vector3(x, y0 + 0.3, z), c, 30 if is_smoke else 26, 2.0 if is_smoke else 3.5, 2.2 if is_smoke else 0.9, 1.1, radius * 1.4, 0.0)
		"meteor":
			var delay: float = e.get("delay", 0.0)
			var fall: float = e.get("fall", 0.35)
			var small_m: bool = e.get("small", false)
			var rock := _mi(_sph(0.4 if small_m else 0.8, 8), _mat(e.get("color", "#ff7a2a"), 2.5), Vector3(x + 4.0, y0 + 16.0, z - 4.0), self)
			rock.visible = false
			var tw := create_tween()
			tw.tween_interval(delay)
			tw.tween_callback(func() -> void: rock.visible = true)
			tw.tween_property(rock, "position", Vector3(x, y0, z), fall)
			tw.tween_callback(func() -> void:
				rock.queue_free()
				handle_vfx({"type": "explosion", "x": x, "z": z, "radius": 1.5 if small_m else radius * 0.6, "color": e.get("color", "#ff7a2a")})
			)
		"blink":
			burst(Vector3(x, y0 + 1.0, z), c, 24, 4.0, 0.7, 0.45, 0.8, 0.0)
			decal(x, z, 1.6, c, 0.4, true)
		"laser", "lightning":
			var tx: float = e.get("tx", x)
			var tz: float = e.get("tz", z)
			var from := Vector3(x, 6.0, z) if typ == "laser" else Vector3(tx + 0.5, 14.0, tz - 0.5)
			_beam(from, Vector3(tx, height_at(tx, tz) + 1.0, tz), c, 0.25, 0.12 if typ == "laser" else 0.08)
			burst(Vector3(tx, height_at(tx, tz) + 1.0, tz), c, 10, 3.0, 0.6, 0.3, 0.5)
		"shield", "aura", "roots", "mark":
			var u = e.get("unit", null)
			if u == null:
				return
			var dur: float = e.get("dur", 1.0)
			match typ:
				"shield":
					_follow(u, _sph(1.4, 12), c, dur, 1.1, 0.25, Vector3.ONE)
				"aura":
					_follow(u, _ring_mesh(0.85, 1.0), c, dur, 0.15, 0.8, Vector3(1.6, 0.05, 1.6))
				"roots":
					_follow(u, _ring_mesh(0.7, 0.95), c, dur, 0.3, 0.9, Vector3(1, 0.3, 1))
				"mark":
					_follow(u, _sph(0.35, 4), c, dur, 3.4, 0.9, Vector3(1, 1.6, 1))
		"trail", "muzzle":
			var u = e.get("unit", null)
			if u != null:
				burst(Vector3(u.x, height_at(u.x, u.z) + 1.0, u.z), c, 12, 2.0, 0.6, 0.4, 0.6, 0.0)


func _on_damage(e: Dictionary) -> void:
	var t = e["target"]
	if t == null or float(e["amount"]) < 1.0:
		return
	var p = game.player
	var involves: bool = e["src"] == p or t == p
	if not involves and t.kind != "hero":
		return
	if not involves and randf() < 0.5:
		return
	var c := Color.html("#ffb84a")
	if e["dtype"] == "magic":
		c = Color.html("#c79bff")
	elif e["dtype"] == "true":
		c = Color.WHITE
	if t == p:
		c = Color.html("#ff5a5a")
	var crit: bool = e["crit"]
	float_text(t, ("*" if crit else "") + str(roundi(e["amount"])), c, 1.35 if crit else (0.9 if t == p else 1.0))


func float_text(u, text: String, c: Color, scale: float = 1.0, y_off: float = 2.2) -> void:
	if _texts > 50:
		return
	_texts += 1
	var lb := Label3D.new()
	lb.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lb.no_depth_test = true
	lb.text = text
	lb.modulate = c
	lb.outline_size = 10
	lb.font_size = int(48 * scale)
	lb.pixel_size = 0.012
	var start := Vector3(u.x + (randf() - 0.5) * 0.8, height_at(u.x, u.z) + y_off + (6.0 if u.kind == "tower" else 0.0), u.z)
	lb.position = start
	add_child(lb)
	var tw := create_tween()
	tw.set_parallel(true)
	tw.tween_property(lb, "position", start + Vector3(0, 1.5, 0), 0.9)
	tw.tween_property(lb, "modulate:a", 0.0, 0.9).set_delay(0.6)
	tw.set_parallel(false)
	tw.tween_callback(func() -> void:
		_texts -= 1
		lb.queue_free()
	)


func _on_death(e: Dictionary) -> void:
	var u = e["unit"]
	var col := "#ffffff"
	if u.kind == "hero":
		col = u.def["colors"]["accent"]
	elif u.kind == "tower" or u.kind == "nexus":
		col = "#5ab4ff" if u.team == 0 else "#ff5a5a"
	if u.kind == "tower" or u.kind == "nexus":
		handle_vfx({"type": "explosion", "x": u.x, "z": u.z, "radius": 10.0 if u.kind == "nexus" else 6.0, "color": "#ffb04a"})
		burst(Vector3(u.x, 4.0, u.z), Color.html("#8a7a6a"), 60, 7.0, 2.0, 1.4, 3.0, -8.0)
		burst(Vector3(u.x, 6.0, u.z), Color.html(col), 40, 9.0, 1.2, 1.0, 2.0)
		shake = maxf(shake, 0.9)
	else:
		burst(Vector3(u.x, 1.0, u.z), Color.html(col), 30 if u.kind == "hero" else 8, 3.0, 0.9, 0.7)


# ------------------------------------------------------------------ aim / picking
func show_aim(h, a, aim_point) -> void:
	if a == null or h == null:
		aim_root.visible = false
		return
	aim_root.visible = true
	var tgt: String = a["target"]
	var rng: float = float(a.get("radius", a.get("range", 3.0))) if tgt == "self" else float(a["range"])
	if rng <= 0.0:
		rng = 3.0
	aim_root.position = Vector3(h.x, height_at(h.x, h.z) + 0.12, h.z)
	var rr := minf(rng, 30.0)
	aim_ring.scale = Vector3(rr, 0.02, rr)
	var dx: float = aim_point.x - h.x
	var dz: float = aim_point.y - h.z
	var d := minf(Vector2(dx, dz).length(), rng)
	var ang := atan2(dx, dz)
	aim_arrow.visible = tgt == "direction"
	aim_spot.visible = tgt in ["point", "unit", "self"]
	if aim_arrow.visible:
		var wdt: float = float(a["width"]) * 2.0 + 0.6 if a.has("width") else 1.4
		aim_arrow.rotation.y = ang
		aim_arrow.scale = Vector3(wdt, 1, rr)
		aim_arrow.position = Vector3(sin(ang) * rr * 0.5, 0, cos(ang) * rr * 0.5)
	if aim_spot.visible:
		var r: float = float(a.get("radius", 1.2 if tgt == "unit" else float(a.get("range", 2.0))))
		aim_spot.position = Vector3.ZERO if tgt == "self" else Vector3(sin(ang) * d, 0, cos(ang) * d)
		aim_spot.scale = Vector3(r, 1, r)


## World point (x, z) on the y=0 plane under a screen position.
func screen_to_ground(sp: Vector2) -> Vector2:
	var o := camera.project_ray_origin(sp)
	var n := camera.project_ray_normal(sp)
	if absf(n.y) < 1e-5:
		return Vector2(o.x, o.z)
	var t := -o.y / n.y
	var p := o + n * t
	return Vector2(p.x, p.z)
