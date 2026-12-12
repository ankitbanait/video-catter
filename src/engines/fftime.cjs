// 0.15.5: a time for an ffmpeg option (-ss, -t). String(2e-14) is "2e-14", which ffmpeg refuses ("Invalid duration"),
// so every time goes through toFixed: no exponent, microsecond precision, and values under a microsecond become 0.
function ffTime(v) { const n = Number(v); return (Number.isFinite(n) && Math.abs(n) >= 5e-7 ? n : 0).toFixed(6); }
module.exports = { ffTime };
