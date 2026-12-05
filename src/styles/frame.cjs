'use strict';
// Frame sizes for each shape (kept in step with the pack's collage.js `frame`).
function frame(shape) {
  const [W, H] = shape === '9:16' ? [1080, 1920] : shape === '1:1' ? [1080, 1080] : shape === '4:5' ? [1080, 1350] : [1920, 1080];
  return { W, H };
}
module.exports = { frame };
