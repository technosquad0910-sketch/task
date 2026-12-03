extends RefCounted
## Projectile entity (homing basic attacks and skillshots).
## Port of Projectile in web/src/core/entities.js.
##
## on_hit: Callable(u, p)   (always 2 args; ignore the ones you don't need)
## on_expire: Callable(p)

const UnitScript = preload("res://scripts/core/unit.gd")

var id: int = 0
var alive: bool = true
var traveled: float = 0.0
var hit: Dictionary = {}  # set of unit ids
var pierce: bool = false
var heroes_only: bool = false
var homing = null  # target Unit or null
var width: float = 0.5
var x: float = 0.0
var z: float = 0.0
var y: float = 1.2
var px: float = 0.0
var pz: float = 0.0
var dx: float = 0.0
var dz: float = 0.0
var has_dir: bool = false  # JS: p.dx !== undefined
var speed: float = 24.0
var max_range: float = 0.0
var team: int = 0
var src = null
var visual: String = "bolt"
var color: String = "#ffffff"
var size: float = 0.5
var on_hit: Callable = Callable()
var on_expire: Callable = Callable()


## o keys: x, z, y, dx, dz, speed, range, width, team, src, visual, color, size,
## pierce, heroesOnly, homing, onHit, onExpire
func setup(o: Dictionary):
	for k in o:
		var v = o[k]
		match k:
			"x": x = float(v)
			"z": z = float(v)
			"y": y = float(v)
			"dx":
				dx = float(v)
				has_dir = true
			"dz": dz = float(v)
			"speed": speed = float(v)
			"range": max_range = float(v)
			"width": width = float(v)
			"team": team = int(v)
			"src": src = v
			"visual": visual = str(v)
			"color": color = str(v)
			"size": size = float(v)
			"pierce": pierce = bool(v)
			"heroesOnly": heroes_only = bool(v)
			"homing": homing = v
			"onHit": on_hit = v
			"onExpire": on_expire = v
	id = UnitScript.alloc_id()
	px = x
	pz = z
	return self


func clear_refs() -> void:
	homing = null
	src = null
	on_hit = Callable()
	on_expire = Callable()
