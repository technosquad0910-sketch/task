extends RefCounted
## Pure math / utility helpers. 1:1 port of web/src/core/util.js.
## Usage: const Util = preload("res://scripts/core/util.gd"); Util.dist(...)

const MASK32 := 0xFFFFFFFF


## Emulates JavaScript Math.imul on 32-bit operands. Inputs may be any int
## (only the low 32 bits are used); the result is returned as an UNSIGNED
## 32-bit value (0..2^32-1), i.e. the same bit pattern Math.imul yields.
## Split into 16-bit halves so no intermediate product overflows int64.
static func imul32(a: int, b: int) -> int:
	a = a & MASK32
	b = b & MASK32
	var a_lo := a & 0xFFFF
	var a_hi := (a >> 16) & 0xFFFF
	var b_lo := b & 0xFFFF
	var b_hi := (b >> 16) & 0xFFFF
	var lo := a_lo * b_lo
	var mid := ((a_hi * b_lo + a_lo * b_hi) & 0xFFFF) << 16
	return (lo + mid) & MASK32


## mulberry32 PRNG, bit-exact with the JavaScript version.
class Mulberry32:
	extends RefCounted
	var a: int = 0

	func _init(seed: int) -> void:
		a = seed & 0xFFFFFFFF

	func next() -> float:
		a = (a + 0x6D2B79F5) & 0xFFFFFFFF
		var t: int = a
		# t = Math.imul(t ^ (t >>> 15), t | 1)
		t = _imul(t ^ (t >> 15), t | 1)
		# t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		t = (t ^ ((t + _imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
		# ((t ^ (t >>> 14)) >>> 0) / 4294967296
		return float((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296.0

	static func _imul(x: int, y: int) -> int:
		x = x & 0xFFFFFFFF
		y = y & 0xFFFFFFFF
		var lo := (x & 0xFFFF) * (y & 0xFFFF)
		var mid := ((((x >> 16) & 0xFFFF) * (y & 0xFFFF) + (x & 0xFFFF) * ((y >> 16) & 0xFFFF)) & 0xFFFF) << 16
		return (lo + mid) & 0xFFFFFFFF


static func mulberry32(seed: int) -> Mulberry32:
	return Mulberry32.new(seed)


static func lerpf_(a: float, b: float, t: float) -> float:
	return a + (b - a) * t


static func dist2(ax: float, az: float, bx: float, bz: float) -> float:
	return (ax - bx) * (ax - bx) + (az - bz) * (az - bz)


static func dist(ax: float, az: float, bx: float, bz: float) -> float:
	return sqrt(dist2(ax, az, bx, bz))


static func udist(a, b) -> float:
	return sqrt(dist2(a.x, a.z, b.x, b.z))


## Returns {x, z} normalized (or zero vector).
static func norm(x: float, z: float) -> Dictionary:
	var l := sqrt(x * x + z * z)
	if l > 1e-6:
		return {"x": x / l, "z": z / l}
	return {"x": 0.0, "z": 0.0}


## Distance from point P to segment AB (2D, xz plane).
static func dist_point_seg(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
	var abx := bx - ax
	var abz := bz - az
	var l2 := abx * abx + abz * abz
	var t := 0.0
	if l2 > 0.0:
		t = ((px - ax) * abx + (pz - az) * abz) / l2
	t = clampf(t, 0.0, 1.0)
	return dist(px, pz, ax + abx * t, az + abz * t)


## Same as JS Math.atan2(x, z): 0 = facing +z.
static func angle_of(x: float, z: float) -> float:
	return atan2(x, z)


## Angle difference in [-PI, PI]
static func ang_diff(a: float, b: float) -> float:
	var d := a - b
	while d > PI:
		d -= TAU
	while d < -PI:
		d += TAU
	return d


static func level_value(arr, lvl: int) -> float:
	if arr == null or not (arr is Array) or arr.is_empty():
		return 0.0
	var i: int = clampi(lvl - 1, 0, arr.size() - 1)
	return float(arr[i])


static func sign_f(v: float) -> float:
	if v > 0.0:
		return 1.0
	if v < 0.0:
		return -1.0
	return 0.0


## Parses "#rrggbb" into a Color (helper used by render/UI).
static func col(hex: String, alpha: float = 1.0) -> Color:
	var c := Color.html(hex)
	c.a = alpha
	return c
