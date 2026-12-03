extends RefCounted
## Map layout: lanes, towers, jungle camps, obstacles. Port of web/src/core/map.js
## (NavGrid lives in nav_grid.gd). Deterministic (seeded) so every platform
## builds the identical battlefield.

const Util = preload("res://scripts/core/util.gd")

const BOUND := 112.0
const CELL := 2.0
const RIVER_WIDTH := 7.0
const SEED := 1337
const SQRT2 := 1.4142135623730951

# Blue lanes (from blue base to red base). Red uses the reversed path.
const LANES := {
	"top": [[-86, 86], [-97, 68], [-98, -86], [-88, -98], [68, -97], [86, -86]],
	"mid": [[-84, 84], [84, -84]],
	"bot": [[-86, 86], [-68, 97], [86, 98], [98, 88], [97, -68], [86, -86]],
}
const LANE_NAMES := ["top", "mid", "bot"]

const BASES := [
	{"team": 0, "nexus": [-88.0, 88.0], "fountain": [-101.0, 101.0], "spawn": [-100.0, 100.0]},
	{"team": 1, "nexus": [88.0, -88.0], "fountain": [101.0, -101.0], "spawn": [100.0, -100.0]},
]

# Tower positions per lane, ordered outer -> inner -> base (blue).
const BLUE_TOWERS := {
	"top": [[-98, -28], [-98, 28], [-96, 66]],
	"mid": [[-26, 26], [-50, 50], [-70, 70]],
	"bot": [[28, 98], [-28, 98], [-66, 96]],
}

# Jungle camps. Blue-side camps; red's are reflected.
const BLUE_CAMPS := [
	{"type": "ember", "x": -62.0, "z": 8.0},
	{"type": "wolf", "x": -56.0, "z": -30.0},
	{"type": "frost", "x": -8.0, "z": 62.0},
	{"type": "beetle", "x": 30.0, "z": 56.0},
]

# Corridors through the jungle so it stays navigable (blue side + reflection).
const CORRIDORS := [
	[[-80, 60], [-62, 8]], [[-62, 8], [-56, -30]], [[-56, -30], [-44, -44]], [[-62, 8], [-30, 30]],
	[[-60, 80], [-8, 62]], [[-8, 62], [30, 56]], [[30, 56], [44, 44]], [[-8, 62], [-30, 30]],
	[[-56, -30], [-98, -40]], [[30, 56], [40, 98]], [[-30, 30], [-44, -44]], [[-30, 30], [44, 44]],
]

static var _lane_segs: Array = []


static func tower_layout() -> Array:
	var out: Array = []
	for lane in LANE_NAMES:
		var blue: Array = BLUE_TOWERS[lane]
		for i in blue.size():
			out.append({"team": 0, "lane": lane, "tier": i, "x": float(blue[i][0]), "z": float(blue[i][1])})
		# red's lane `lane` is the reflection of blue's opposite lane
		var src: String = "bot" if lane == "top" else ("top" if lane == "bot" else "mid")
		var red: Array = BLUE_TOWERS[src]
		for i in red.size():
			out.append({"team": 1, "lane": lane, "tier": i, "x": -float(red[i][0]), "z": -float(red[i][1])})
	return out


## Array of {x, z}. Red's lane is the same physical lane walked in reverse.
static func lane_path(team: int, lane: String) -> Array:
	var pts: Array = LANES[lane]
	var out: Array = []
	for p in pts:
		out.append({"x": float(p[0]), "z": float(p[1])})
	if team != 0:
		out.reverse()
	return out


static func camp_layout() -> Array:
	var out: Array = []
	for c in BLUE_CAMPS:
		out.append({"type": c["type"], "x": c["x"], "z": c["z"], "side": 0})
		out.append({"type": c["type"], "x": -float(c["x"]), "z": -float(c["z"]), "side": 1})
	out.append({"type": "golem", "x": -44.0, "z": -44.0, "side": 2})
	out.append({"type": "wyrm", "x": 44.0, "z": 44.0, "side": 2})
	return out


static func all_lane_segments() -> Array:
	if _lane_segs.is_empty():
		for k in LANE_NAMES:
			var p: Array = LANES[k]
			for i in range(p.size() - 1):
				_lane_segs.append([float(p[i][0]), float(p[i][1]), float(p[i + 1][0]), float(p[i + 1][1])])
	return _lane_segs


## Distance to the river centre line (x = z diagonal).
static func river_dist(x: float, z: float) -> float:
	return absf(x - z) / SQRT2


static func lane_dist(x: float, z: float) -> float:
	var m := 1e9
	for s in all_lane_segments():
		m = minf(m, Util.dist_point_seg(x, z, s[0], s[1], s[2], s[3]))
	return m


static func corridor_dist(x: float, z: float) -> float:
	var m := 1e9
	for c in CORRIDORS:
		var a: Array = c[0]
		var b: Array = c[1]
		m = minf(m, Util.dist_point_seg(x, z, a[0], a[1], b[0], b[1]))
		m = minf(m, Util.dist_point_seg(x, z, -a[0], -a[1], -b[0], -b[1]))
	return m


static func _obstacle_ok(x: float, z: float, r: float, camps: Array, towers: Array, obs: Array) -> bool:
	if lane_dist(x, z) < 7.0 + r:
		return false
	if river_dist(x, z) < 6.0 + r and absf(x) < 95.0:
		return false
	for c in camps:
		var cr := 11.0 if (c["type"] == "wyrm" or c["type"] == "golem") else 8.0
		if Util.dist(x, z, c["x"], c["z"]) < cr + r:
			return false
	for t in towers:
		if Util.dist(x, z, t["x"], t["z"]) < 6.0 + r:
			return false
	for b in BASES:
		if Util.dist(x, z, b["nexus"][0], b["nexus"][1]) < 26.0 + r:
			return false
	for o in obs:
		if Util.dist(x, z, o["x"], o["z"]) < o["r"] + r + 0.6:
			return false
	return true


## Procedurally place trees and rocks in the jungle, keeping lanes, river,
## camps and bases clear. Returns [{x,z,r,type,s,border?}].
static func build_obstacles() -> Array:
	var rnd = Util.mulberry32(SEED)
	var camps := camp_layout()
	var towers := tower_layout()
	var obs: Array = []
	var B := BOUND
	var tries := 0
	while obs.size() < 520 and tries < 30000:
		tries += 1
		var x: float = (rnd.next() * 2.0 - 1.0) * (B - 4.0)
		var z: float = (rnd.next() * 2.0 - 1.0) * (B - 4.0)
		var is_rock: bool = rnd.next() < 0.28
		var r: float
		if is_rock:
			r = 1.4 + rnd.next() * 1.6
		else:
			r = 1.1 + rnd.next() * 0.9
		# keep some open corridors: skip points near corridor lines through jungle
		if corridor_dist(x, z) < 3.2 + r:
			continue
		if not _obstacle_ok(x, z, r, camps, towers, obs):
			continue
		var typ := "rock" if is_rock else "tree"
		obs.append({"x": x, "z": z, "r": r, "type": typ, "s": rnd.next(), "border": false})
		# symmetric counterpart for fairness
		if _obstacle_ok(-x, -z, r, camps, towers, obs):
			obs.append({"x": -x, "z": -z, "r": r, "type": typ, "s": rnd.next(), "border": false})
	# Border forest outside the lanes (decorative + blocking)
	var i := -B
	while i <= B:
		for p in [[i, -B - 1.0], [i, B + 1.0], [-B - 1.0, i], [B + 1.0, i]]:
			obs.append({"x": p[0], "z": p[1], "r": 2.0, "type": "tree", "s": rnd.next(), "border": true})
		i += 3.2
	return obs
