/* Lofi preview image: maxresdefault -> hqdefault -> local Saint art. YouTube serves a 120x90 grey placeholder for missing sizes, so treat that as a miss too. */
function lofiThumbFallback(img) {
  var s = img.getAttribute('src') || '';
  if (s.indexOf('maxresdefault') !== -1) img.src = 'https://i.ytimg.com/vi/PCJgxw-EUG0/hqdefault.jpg';
  else if (s.indexOf('i.ytimg.com') !== -1) img.src = 'assets/saint-losangeles.jpg';
  else { img.onerror = null; img.style.visibility = 'hidden'; }
}
function lofiThumbCheck(img) { if (img.naturalWidth && img.naturalWidth <= 120 && (img.getAttribute('src') || '').indexOf('i.ytimg.com') !== -1) lofiThumbFallback(img); }
