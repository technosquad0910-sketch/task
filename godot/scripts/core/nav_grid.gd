extends RefCounted
## Navigation grid + A* with octile heuristic + string-pull smoothing.
## Port of NavGrid / MinHeap from web/src/core/map.js.

const Util = preload("res://scripts/core/util.gd")
const MapLayout = preload("res://scripts/core/map_layout.gd")

const SQRT2 := 1.4142135623730951

var cell: float = MapLayout.CELL
var half: float = MapLayout.BOUND + 2.0
var n: int = 0
var blocked := PackedByteArray()

# A* scratch buffers (allocated lazily, reused between searches)
var _g := PackedFloat32Array()
var _from := PackedInt32Array()
var _stamp := PackedInt32Array()
var _closed := PackedInt32Array()
var _gen: int = 0
# heap storage
var _hk := PackedInt32Array()
var _hp := PackedFloat64Array()
var _hsize: int = 0


## obstacles/statics: Arrays of Dictionaries with x, z, r.
func _init(obstacles: Array, statics: Array) -> void:
	n = int(ceil((half * 2.0) / cell))
	blocked.resize(n * n)
	blocked.fill(0)
	for o in obstacles:
		_mark(o)
	for o in statics:
		_mark(o)
	# out of bounds
	for i in n:
		for j in n:
			var x := to_world(i)
			var z := to_world(j)
			if absf(x) > MapLayout.BOUND or absf(z) > MapLayout.BOUND:
				blocked[j * n + i] = 1


func _mark(o: Dictionary) -> void:
	var pad := 0.7
	var rr: float = float(o["r"]) + pad
	var ox: float = o["x"]
	var oz: float = o["z"]
	var i0 := to_cell(ox - rr)
	var i1 := to_cell(ox + rr)
	var j0 := to_cell(oz - rr)
	var j1 := to_cell(oz + rr)
	for i in range(i0, i1 + 1):
		for j in range(j0, j1 + 1):
			if i < 0 or j < 0 or i >= n or j >= n:
				continue
			var cx := to_world(i)
			var cz := to_world(j)
			if Util.dist(cx, cz, ox, oz) < rr:
				blocked[j * n + i] = 1


func to_cell(v: float) -> int:
	return int(floor((v + half) / cell))


func to_world(i: int) -> float:
	return -half + (float(i) + 0.5) * cell


func is_blocked(x: float, z: float) -> bool:
	var i := to_cell(x)
	var j := to_cell(z)
	if i < 0 or j < 0 or i >= n or j >= n:
		return true
	return blocked[j * n + i] == 1


## Returns [i, j] of the nearest open cell (searching growing squares).
func nearest_open(i: int, j: int) -> Array:
	# (JS reads undefined for out-of-range cells; clamp to stay in bounds.)
	i = clampi(i, 0, n - 1)
	j = clampi(j, 0, n - 1)
	if blocked[j * n + i] == 0:
		return [i, j]
	for r in range(1, 8):
		for di in range(-r, r + 1):
			for dj in range(-r, r + 1):
				var a := i + di
				var b := j + dj
				if a >= 0 and b >= 0 and a < n and b < n and blocked[b * n + a] == 0:
					return [a, b]
	return [i, j]


func line_clear(ax: float, az: float, bx: float, bz: float) -> bool:
	var d := Util.dist(ax, az, bx, bz)
	var steps := int(ceil(d / (cell * 0.5)))
	for s in range(1, steps + 1):
		var t := float(s) / float(steps)
		if is_blocked(ax + (bx - ax) * t, az + (bz - az) * t):
			return false
	return true


func _h(k: int, ti: int, tj: int) -> float:
	var ki := k % n
	var kj := int(float(k) / float(n))
	var dx := float(absi(ki - ti))
	var dz := float(absi(kj - tj))
	return (dx + dz) + (SQRT2 - 2.0) * minf(dx, dz)


# ---- binary min-heap (keys + priorities in parallel packed arrays)
func _heap_push(key: int, pri: float) -> void:
	if _hsize >= _hk.size():
		var cap := maxi(64, _hk.size() * 2)
		_hk.resize(cap)
		_hp.resize(cap)
	var i := _hsize
	_hk[i] = key
	_hp[i] = pri
	_hsize += 1
	while i > 0:
		var par := (i - 1) >> 1
		if _hp[par] <= _hp[i]:
			break
		var tk := _hk[par]
		_hk[par] = _hk[i]
		_hk[i] = tk
		var tp := _hp[par]
		_hp[par] = _hp[i]
		_hp[i] = tp
		i = par


func _heap_pop() -> int:
	var top := _hk[0]
	_hsize -= 1
	var lk := _hk[_hsize]
	var lp := _hp[_hsize]
	if _hsize > 0:
		_hk[0] = lk
		_hp[0] = lp
		var i := 0
		while true:
			var l := i * 2 + 1
			var r := l + 1
			var m := i
			if l < _hsize and _hp[l] < _hp[m]:
				m = l
			if r < _hsize and _hp[r] < _hp[m]:
				m = r
			if m == i:
				break
			var tk := _hk[m]
			_hk[m] = _hk[i]
			_hk[i] = tk
			var tp := _hp[m]
			_hp[m] = _hp[i]
			_hp[i] = tp
			i = m
	return top


## A* with octile heuristic; returns smoothed list of waypoints [{x,z}].
func find_path(ax: float, az: float, bx: float, bz: float) -> Array:
	if line_clear(ax, az, bx, bz):
		return [{"x": bx, "z": bz}]
	var s := nearest_open(to_cell(ax), to_cell(az))
	var t := nearest_open(to_cell(bx), to_cell(bz))
	var si: int = s[0]
	var sj: int = s[1]
	var ti: int = t[0]
	var tj: int = t[1]
	var start := sj * n + si
	var goal := tj * n + ti
	if _g.size() != n * n:
		_g.resize(n * n)
		_from.resize(n * n)
		_stamp.resize(n * n)
		_stamp.fill(0)
		_closed.resize(n * n)
		_closed.fill(0)
		_gen = 0
	_gen += 1
	var gen := _gen
	_hsize = 0
	_stamp[start] = gen
	_g[start] = 0.0
	_from[start] = -1
	_heap_push(start, _h(start, ti, tj))
	var found := false
	var iter := 0
	while _hsize > 0 and iter < 16000:
		iter += 1
		var cur := _heap_pop()
		if cur == goal:
			found = true
			break
		if _closed[cur] == gen:
			continue
		_closed[cur] = gen
		var ci := cur % n
		var cj := int(float(cur) / float(n))
		for di in range(-1, 2):
			for dj in range(-1, 2):
				if di == 0 and dj == 0:
					continue
				var ni := ci + di
				var nj := cj + dj
				if ni < 0 or nj < 0 or ni >= n or nj >= n:
					continue
				var k := nj * n + ni
				if blocked[k] != 0 or _closed[k] == gen:
					continue
				var diag := di != 0 and dj != 0
				if diag and (blocked[cj * n + ni] != 0 or blocked[nj * n + ci] != 0):
					continue
				var ng: float = _g[cur] + (SQRT2 if diag else 1.0)
				if _stamp[k] != gen or ng < _g[k]:
					_stamp[k] = gen
					_g[k] = ng
					_from[k] = cur
					# JS pushes ng + h(k) where ng is a double; keep the double here too
					_heap_push(k, ng + _h(k, ti, tj))
	if not found:
		return [{"x": bx, "z": bz}]
	var cells: Array = []
	var kk := goal
	while kk != -1:
		cells.append(kk)
		kk = _from[kk]
	cells.reverse()
	var pts: Array = []
	for c in cells:
		var cc: int = c
		pts.append({"x": to_world(cc % n), "z": to_world(int(float(cc) / float(n)))})
	pts[pts.size() - 1] = {"x": bx, "z": bz}
	# string-pull smoothing
	var out: Array = []
	var cx := ax
	var cz := az
	var i := 0
	while i < pts.size():
		var j := pts.size() - 1
		while j > i and not line_clear(cx, cz, pts[j]["x"], pts[j]["z"]):
			j -= 1
		out.append(pts[j])
		cx = pts[j]["x"]
		cz = pts[j]["z"]
		i = j + 1
	return out
