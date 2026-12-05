/* Round 4, Phase G (section 7): one registry for every tool. The sidebar groups, the group pages, the tool page,
   ⌘K search, Recent, Favourites and "drop a file to see what you can do" are all generated from this list, so a new
   tool is one entry here plus its engine. Groups follow JellyKit's (without Career), under Create and Everyday tools.
   engine: 'native' runs in the main process (ffmpeg, sharp, PDF helper); 'js' runs in this window (text, maths).
   also: other group pages that list the tool. kinds: files it takes (default: its group's). options: its settings. */
(() => {
  const groups = [
    { id: 'video', name: 'Video', section: 'Create', icon: 'film', title: 'Video tools', sub: 'Reframe, trim, speed up, join or compress a video.' },
    { id: 'audio', name: 'Audio', section: 'Create', icon: 'audio-lines', title: 'Audio tools', sub: 'Clean up, even out, join or convert sound.' },
    { id: 'image', name: 'Image', section: 'Create', icon: 'image', title: 'Image tools', sub: 'Resize, convert, compress and tidy up pictures.' },
    { id: 'pdf', name: 'PDF', section: 'Create', icon: 'files', title: 'Your PDF workspace', sub: 'Organize, edit and convert documents in one place.' },
    { id: 'social', name: 'Social', section: 'Create', icon: 'share-2', title: 'Social tools', sub: 'The right size, shape and length for each platform.' },
    { id: 'text', name: 'Text', section: 'Everyday tools', icon: 'type', title: 'Text tools', sub: 'Count, clean up, sort and change text. Results update as you type.' },
    { id: 'security', name: 'Security', section: 'Everyday tools', icon: 'shield-check', title: 'Security tools', sub: 'Passwords, checksums and clean photos, made on this Mac.' },
    { id: 'utilities', name: 'Utilities', section: 'Everyday tools', icon: 'calculator', title: 'Utilities', sub: 'Quick conversions, calculators and timers.' }
  ];
  const sel = (id, label, options) => ({ type: 'select', id, label, options });
  const chk = (id, label, value = true) => ({ type: 'check', id, label, value });
  const numf = (id, label, value, min, max, step) => ({ type: 'number', id, label, value, min, max, step });
  const txt = (id, label, value = '', placeholder = '') => ({ type: 'text', id, label, value, placeholder });
  const rng = (id, label, value, min, max, unit = '') => ({ type: 'range', id, label, value, min, max, unit });

  const list = [
    // ----- Video (existing tools first, unchanged) -----
    { id: 'trim', name: 'Trim video', keywords: 'cut shorten clip mp4 mov', group: 'video', icon: 'scissors', desc: 'Keep only the moment you need.' },
    { id: 'reframe', name: 'Crop for Reels & Shorts', group: 'video', also: ['social'], icon: 'smartphone', desc: 'Make a video 9:16, 1:1 or 4:5, with a blurred background or cropped to fill.', engine: 'native', action: 'Reframe video', keywords: 'vertical portrait tiktok instagram youtube shorts aspect',
      options: [sel('v-ratio', 'Shape', ['9:16 (Reels, Shorts, TikTok)', '1:1 (square post)', '4:5 (Instagram portrait)', '16:9 (YouTube)']), sel('v-fill', 'Fill the space with', ['Blurred background', 'Crop to fill', 'Black bars']), sel('v-res', 'Size', ['1080 wide', '720 wide'])] },
    { id: 'vcompress', name: 'Video compressor', keywords: 'smaller shrink reduce size mp4 mov email', group: 'video', icon: 'minimize-2', desc: 'Make recordings easier to share.' },
    { id: 'tosize', name: 'Compress to a size', group: 'video', also: ['social'], icon: 'gauge', desc: 'Fit a video under 8, 16, 25, 50 or 100 MB for Discord, WhatsApp or email.', engine: 'native', action: 'Compress to size', keywords: 'shrink smaller discord whatsapp email limit mb',
      options: [sel('v-target', 'Fit under', ['8 MB (Discord)', '16 MB (WhatsApp)', '25 MB (email)', '50 MB', '100 MB'])] },
    { id: 'speed', name: 'Change speed', group: 'video', also: ['audio'], kinds: ['video', 'audio'], what: 'a video or sound file', icon: 'fast-forward', desc: 'Speed up or slow down, keeping voices at their normal pitch.', engine: 'native', action: 'Change speed', keywords: 'fast slow motion timelapse',
      options: [sel('v-speed', 'Speed', ['2×', '1.5×', '1.25×', '0.75×', '0.5×', '0.25×', '3×', '4×']), chk('v-sound', 'Keep the sound')] },
    { id: 'silence', name: 'Remove pauses', group: 'video', also: ['audio'], kinds: ['video', 'audio'], what: 'a video or recording', icon: 'audio-waveform', desc: 'Cut the silent gaps out of a talk or voice-over.', engine: 'native', action: 'Remove pauses', keywords: 'silence jump cut dead air gaps talking head',
      options: [sel('v-min', 'Cut pauses longer than', ['Pauses longer than 0.7 s', 'Pauses longer than 0.5 s', 'Pauses longer than 1 s', 'Pauses longer than 2 s']), sel('v-threshold', 'Room', ['Quiet room (-35 dB)', 'Noisy room (-28 dB)', 'Very quiet (-45 dB)'])] },
    { id: 'joinvideo', what: 'videos', name: 'Join videos', group: 'video', icon: 'combine', desc: 'Put clips end to end in one video.', engine: 'native', order: true, action: 'Join videos', keywords: 'merge combine concat stitch',
      options: [txt('v-outputname', 'File name', 'Joined video.mp4')] },
    { id: 'rotate', name: 'Rotate or flip video', group: 'video', icon: 'rotate-cw', desc: 'Turn a sideways phone video the right way up.', engine: 'native', action: 'Save video', keywords: 'turn sideways upside down mirror',
      options: [sel('v-option', 'Turn', ['Rotate right 90°', 'Rotate left 90°', 'Rotate 180°', 'Flip left-right', 'Flip upside down'])] },
    { id: 'mute', name: 'Remove sound', group: 'video', icon: 'volume-x', desc: 'Keep the picture and drop the sound. Quick, with no quality lost.', engine: 'native', action: 'Remove sound', keywords: 'mute silent audio' },
    { id: 'fade', name: 'Fade in & out', group: 'video', also: ['audio'], kinds: ['video', 'audio'], what: 'a video or sound file', icon: 'sunset', desc: 'Fade picture and sound from and to black at the start and end.', engine: 'native', action: 'Add fades', keywords: 'fade black start end',
      options: [sel('v-in', 'Fade in', ['1 s', '0.5 s', '2 s', 'None']), sel('v-out', 'Fade out', ['1 s', '0.5 s', '2 s', 'None'])] },
    { id: 'greenscreen', name: 'Remove green screen', group: 'video', icon: 'wand-sparkles', desc: 'Make a green or blue background transparent.', engine: 'native', action: 'Remove background', keywords: 'chroma key chromakey transparent alpha',
      options: [sel('v-out', 'Save as', ['Transparent video (MOV)', 'Transparent video (WebM)', 'Black background (MP4)']), sel('v-key', 'Background colour', ['Green', 'Blue']), rng('v-strength', 'Strength', 30, 0, 100, '%')] },
    { id: 'contact', name: 'Contact sheet', group: 'video', icon: 'layout-grid', desc: 'One picture with frames from across the whole video.', engine: 'native', action: 'Make contact sheet', keywords: 'thumbnails grid frames preview storyboard',
      options: [sel('v-grid', 'Frames', ['4 × 4', '3 × 3', '5 × 5', '4 × 6']), sel('v-option', 'Format', ['JPG', 'PNG'])] },
    { id: 'frame', name: 'Video frame to image', keywords: 'still snapshot png jpg export picture', group: 'video', icon: 'image', desc: 'Save a moment as a PNG or JPG.' },
    { id: 'gif', name: 'Video to GIF', keywords: 'animated loop meme', group: 'video', icon: 'images', desc: 'Turn a short moment into a loop.' },
    { id: 'vconvert', name: 'Video format converter', keywords: 'mp4 mov webm mkv avi m4v change format', group: 'video', icon: 'repeat-2', desc: 'Choose a format that works anywhere.' },
    { id: 'vaudio', name: 'Video to audio', keywords: 'extract sound mp3 wav m4a rip', group: 'video', also: ['audio'], icon: 'audio-lines', desc: 'Keep just the sound from your video.' },
    // ----- Audio -----
    { id: 'aclean', name: 'Clean up audio', keywords: 'noise hum denoise enhance voice podcast', group: 'audio', icon: 'audio-lines', desc: 'Reduce background noise and balance voice.' },
    { id: 'loudness', name: 'Even out loudness', group: 'audio', also: ['video', 'social'], kinds: ['audio', 'video'], what: 'a recording or video', icon: 'activity', desc: 'Set the volume to what YouTube, Instagram, TikTok or podcasts expect.', engine: 'native', action: 'Even out loudness', keywords: 'normalise normalize lufs volume level',
      options: [sel('v-target', 'Target', ['−14 LUFS (YouTube, Instagram, TikTok)', '−16 LUFS (podcasts)', '−23 LUFS (broadcast)'])] },
    { id: 'atrim', name: 'Trim audio', keywords: 'cut shorten mp3 wav', group: 'audio', icon: 'scissors', desc: 'Keep the part of a recording you need.' },
    { id: 'avolume', name: 'Louder or quieter', group: 'audio', kinds: ['audio', 'video'], what: 'a recording or video', icon: 'volume-2', desc: 'Raise or lower the volume without clipping.', engine: 'native', action: 'Change volume', keywords: 'volume gain boost',
      options: [sel('v-option', 'Change', ['+6 dB (louder)', '+3 dB (a little louder)', '−3 dB (a little quieter)', '−6 dB (quieter)'])] },
    { id: 'ajoin', name: 'Join audio', group: 'audio', kinds: ['audio', 'video'], what: 'recordings', icon: 'combine', desc: 'Put recordings end to end, with an optional crossfade.', engine: 'native', order: true, action: 'Join audio', keywords: 'merge combine crossfade concat',
      options: [sel('v-cross', 'Crossfade', ['None', '0.5 s', '1 s', '2 s']), sel('v-option', 'Save as', ['MP3', 'M4A', 'WAV'])] },
    { id: 'aconvert', name: 'Audio converter', group: 'audio', kinds: ['audio', 'video'], what: 'recordings', icon: 'repeat-2', desc: 'MP3, M4A, WAV, FLAC or OGG.', engine: 'native', action: 'Convert audio', keywords: 'mp3 wav flac ogg m4a aac aiff format',
      options: [sel('v-option', 'Save as', ['MP3', 'M4A', 'WAV', 'FLAC', 'OGG'])] },
    // ----- Image -----
    { id: 'bgremove', name: 'Remove image background', keywords: 'cutout transparent png background eraser', group: 'image', icon: 'eraser', desc: 'Prepare a photo for your presentation.' },
    { id: 'iresize', name: 'Resize & crop', keywords: 'scale crop dimensions pixels', group: 'image', icon: 'crop', desc: 'Get the right size for your next task.' },
    { id: 'icompress', name: 'Image compressor', keywords: 'smaller shrink reduce jpg png webp', group: 'image', icon: 'minimize-2', desc: 'Smaller images, with quality control.' },
    { id: 'iconvert', name: 'Image converter', keywords: 'jpg png webp heic avif tiff change format', group: 'image', icon: 'repeat-2', desc: 'JPG, PNG, WebP and more.' },
    { id: 'irotate', name: 'Rotate or flip images', group: 'image', icon: 'rotate-cw', desc: 'Turn or mirror one picture or many.', engine: 'native', action: 'Save images', keywords: 'turn mirror',
      options: [sel('v-option', 'Turn', ['Rotate right 90°', 'Rotate left 90°', 'Rotate 180°', 'Flip left-right', 'Flip upside down'])] },
    { id: 'screenshot', name: 'Screenshot & annotate', keywords: 'capture annotate arrow markup', group: 'image', icon: 'scan-line', desc: 'Capture a screen or window as PNG.' },
    // ----- PDF (existing) -----
    { id: 'editpdf', name: 'PDF editor', keywords: 'edit text annotate', group: 'pdf', icon: 'file-pen-line', desc: 'Reorder, rotate or remove pages, add text and fill in forms.', category: 'Edit' },
    { id: 'merge', name: 'Merge PDFs', keywords: 'combine join pdf', group: 'pdf', icon: 'combine', desc: 'Bring several documents together.', category: 'Organize' },
    { id: 'split', name: 'Split PDF', keywords: 'separate extract pages pdf', group: 'pdf', icon: 'scissors', desc: 'Separate a document into smaller files.', category: 'Organize' },
    { id: 'organize', name: 'Organize pages', keywords: 'reorder delete rotate pages', group: 'pdf', icon: 'layout-grid', desc: 'Reorder, rotate, extract or remove pages.', category: 'Organize', hidden: true },
    { id: 'jpgpdf', name: 'Images to PDF', keywords: 'jpg png photos to pdf', group: 'pdf', icon: 'image', desc: 'Combine JPG and PNG images into a PDF.', category: 'Convert' },
    { id: 'pdfjpg', name: 'PDF to images', keywords: 'pdf to jpg png pictures', group: 'pdf', icon: 'images', desc: 'Save pages as JPG or PNG.', category: 'Convert' },
    { id: 'pcompress', name: 'Compress PDF', keywords: 'smaller shrink reduce pdf', group: 'pdf', icon: 'minimize-2', desc: 'Make your document easier to send.', category: 'Optimize' },
    { id: 'ocr', name: 'Text from scanned pages', keywords: 'scan recognise text searchable', group: 'pdf', icon: 'scan-text', desc: 'Read the text in scanned pages into a text file (OCR).', category: 'Optimize' },
    { id: 'repair', name: 'Repair PDF', keywords: 'fix broken damaged pdf', group: 'pdf', icon: 'wrench', desc: 'Try recovering a damaged document.', category: 'Optimize' },
    { id: 'watermark', name: 'Watermark & page numbers', keywords: 'stamp page numbers', group: 'pdf', icon: 'stamp', desc: 'Label and number your pages.', category: 'Edit' },
    { id: 'forms', name: 'Fill & create forms', keywords: 'fill fields', group: 'pdf', icon: 'list-checks', desc: 'Add fields or complete a form.', category: 'Edit', hidden: true },
    { id: 'protect', name: 'Protect PDF', keywords: 'password encrypt lock', group: 'pdf', also: ['security'], icon: 'lock-keyhole', desc: 'Set a password for opening.', category: 'Protect' },
    { id: 'unlock', name: 'Unlock PDF', keywords: 'remove password decrypt', group: 'pdf', icon: 'lock-keyhole-open', desc: 'Remove protection using your password.', category: 'Protect' },
    { id: 'sign', name: 'Sign PDF', keywords: 'signature', group: 'pdf', icon: 'signature', desc: 'Draw or type your signature and place it on a page.', category: 'Protect' },
    { id: 'compare', name: 'Compare PDF text', keywords: 'diff difference', group: 'pdf', icon: 'columns-2', desc: 'List the lines added or removed between two versions.', category: 'Review' },
    { id: 'summary', name: 'Opening sentences', keywords: 'summarise summarize', group: 'pdf', icon: 'sparkles', desc: 'Pull out the first sentences for a quick read (not an AI summary).', category: 'Review' },
    { id: 'markdown', name: 'PDF to Markdown', keywords: 'md text export', group: 'pdf', icon: 'file-code', desc: 'Extract structured text.', category: 'Convert' },
    // ----- Social -----
    { id: 'thumbnail', name: 'Thumbnail maker', group: 'social', also: ['image', 'video'], kinds: ['video', 'image'], what: 'a video or picture', icon: 'square-play', desc: 'A frame or picture, the right size, with a big headline.', engine: 'native', one: true, action: 'Make thumbnail', keywords: 'youtube cover title headline',
      options: [txt('v-title', 'Headline', '', 'e.g. How I edit 10x faster'), sel('v-size', 'Size', ['YouTube 1280 × 720', 'Square 1080 × 1080', 'Shorts or Reels cover 1080 × 1920']), sel('v-style', 'Style', ['White text, dark shade', 'Yellow text, black outline']), numf('v-time', 'Frame at (seconds, videos)', 5, 0, 100000, 0.1)] },
    { id: 'socialsize', name: 'Social image sizes', group: 'social', also: ['image'], kinds: ['image'], what: 'images', icon: 'frame', desc: 'Fit a picture to a post, story, banner or header without stretching it.', engine: 'native', action: 'Save images', keywords: 'instagram linkedin x twitter facebook pinterest youtube banner header story post resize',
      options: [sel('v-size', 'Size', ['Instagram post 1080 × 1080', 'Instagram portrait 1080 × 1350', 'Story or Reel cover 1080 × 1920', 'YouTube thumbnail 1280 × 720', 'YouTube banner 2560 × 1440', 'X post 1600 × 900', 'X header 1500 × 500', 'LinkedIn post 1200 × 627', 'LinkedIn banner 1584 × 396', 'Facebook cover 1640 × 624', 'Pinterest pin 1000 × 1500']), sel('v-fill', 'Fill the space with', ['Blurred background', 'Crop to fill', 'White bars'])] },
    { id: 'postlength', name: 'Post length checker', group: 'social', also: ['text'], engine: 'js', icon: 'ruler', desc: 'See how a post fits X, Threads, Bluesky, Instagram, LinkedIn and YouTube limits.', keywords: 'character limit count twitter caption' },
    { id: 'threadsplit', name: 'Thread splitter', group: 'social', engine: 'js', icon: 'list-ordered', desc: 'Split long text into numbered posts that fit the limit.', keywords: 'twitter x threads bluesky tweetstorm' },
    { id: 'hashtags', name: 'Hashtag organiser', group: 'social', engine: 'js', icon: 'hash', desc: 'Collect, tidy and count hashtags; removes duplicates.', keywords: 'instagram tags' },
    { id: 'chapters', name: 'YouTube chapters', group: 'social', engine: 'js', icon: 'list-video', desc: 'Check timestamps follow YouTube’s chapter rules and tidy them.', keywords: 'timestamps description sections' },
    // ----- Text -----
    { id: 'wordcount', name: 'Word & character counter', group: 'text', engine: 'js', icon: 'whole-word', desc: 'Words, characters, sentences, and how long it takes to read or say.', keywords: 'count length speaking time reading time script' },
    { id: 'casechange', name: 'Change case', group: 'text', engine: 'js', icon: 'case-sensitive', desc: 'UPPER, lower, Title, Sentence, camelCase, snake_case and more.', keywords: 'uppercase lowercase title capitalize' },
    { id: 'cleanspace', name: 'Clean up text', group: 'text', engine: 'js', icon: 'brush-cleaning', desc: 'Remove extra spaces, empty lines and stray characters.', keywords: 'whitespace trim tidy' },
    { id: 'findreplace', name: 'Find & replace', group: 'text', engine: 'js', icon: 'replace', desc: 'Replace words or patterns everywhere at once.', keywords: 'search regex substitute' },
    { id: 'sortlines', name: 'Sort lines', group: 'text', engine: 'js', icon: 'arrow-down-a-z', desc: 'A to Z, Z to A, by length, by number or shuffled.', keywords: 'order alphabetical random' },
    { id: 'dedupe', name: 'Remove duplicate lines', group: 'text', engine: 'js', icon: 'list-x', desc: 'Keep each line once, in its first place.', keywords: 'unique distinct' },
    { id: 'joinlines', name: 'Join or split lines', group: 'text', engine: 'js', icon: 'wrap-text', desc: 'Turn lines into a list with commas, or split a list into lines.', keywords: 'comma separated list csv' },
    { id: 'extract', name: 'Extract emails, links & tags', group: 'text', engine: 'js', icon: 'filter', desc: 'Pull every email, link, hashtag or @mention out of text.', keywords: 'emails urls links hashtags mentions find' },
    { id: 'textdiff', name: 'Compare text', group: 'text', engine: 'js', icon: 'git-compare', desc: 'See the lines added and removed between two versions.', keywords: 'diff difference changes' },
    { id: 'slug', name: 'URL slug maker', group: 'text', engine: 'js', icon: 'link', desc: 'Turn a title into a clean web address part.', keywords: 'permalink url seo' },
    { id: 'linenumbers', name: 'Number lines', group: 'text', engine: 'js', icon: 'list-ordered', desc: 'Add or remove numbers at the start of each line.', keywords: 'numbered list' },
    { id: 'striphtml', name: 'Remove HTML tags', group: 'text', engine: 'js', icon: 'code-xml', desc: 'Keep the words of a web page and drop the markup.', keywords: 'plain text html' },
    { id: 'reversetext', name: 'Reverse text', group: 'text', engine: 'js', icon: 'arrow-left-right', desc: 'Reverse letters, words or line order.', keywords: 'backwards mirror' },
    { id: 'lorem', name: 'Placeholder text', group: 'text', engine: 'js', icon: 'pilcrow', desc: 'Lorem ipsum paragraphs, sentences or words for layouts.', keywords: 'lorem ipsum dummy filler' },
    // ----- Security -----
    { id: 'password', name: 'Password generator', group: 'security', engine: 'js', icon: 'key-round', desc: 'Strong random passwords, made with this Mac’s secure random numbers.', keywords: 'random secure generate' },
    { id: 'passphrase', name: 'Passphrase generator', group: 'security', engine: 'js', icon: 'key-square', desc: 'Several random words: easy to type, hard to guess.', keywords: 'diceware words memorable' },
    { id: 'strength', name: 'Password strength check', group: 'security', engine: 'js', icon: 'shield-question', desc: 'A rough guide to how long a password would take to guess. Nothing is sent anywhere.', keywords: 'secure weak strong check' },
    { id: 'hashtext', name: 'Text checksum', group: 'security', engine: 'js', icon: 'fingerprint', desc: 'SHA-256, SHA-1, SHA-512 or MD5 of any text.', keywords: 'hash sha256 md5 digest' },
    { id: 'hashfile', name: 'File checksum', group: 'security', engine: 'js', icon: 'file-check', desc: 'Check a download matches its published SHA-256 or MD5.', keywords: 'hash sha256 md5 verify download integrity' },
    { id: 'exif', name: 'Remove photo location', group: 'security', also: ['image', 'social'], kinds: ['image'], what: 'photos', icon: 'map-pin-off', desc: 'Strip location, camera and date details before you share a photo.', engine: 'native', action: 'Save clean copies', keywords: 'exif gps metadata privacy' },
    // ----- Utilities -----
    { id: 'units', name: 'Unit converter', group: 'utilities', engine: 'js', icon: 'arrow-right-left', desc: 'Length, weight, temperature, volume, area, speed, data and time.', keywords: 'convert metric imperial cm inch kg lb celsius fahrenheit' },
    { id: 'aspect', name: 'Aspect ratio calculator', group: 'utilities', also: ['video', 'image'], engine: 'js', icon: 'ratio', desc: 'Find a ratio, or the missing width or height for a new size.', keywords: 'resolution resize 16:9 dimensions' },
    { id: 'percent', name: 'Percentage calculator', group: 'utilities', engine: 'js', icon: 'percent', desc: 'X% of Y, what percent, and percentage change.', keywords: 'percent discount increase decrease' },
    { id: 'timezone', name: 'Time zone converter', group: 'utilities', engine: 'js', icon: 'globe', desc: 'What time it is somewhere else, for a meeting or a live stream.', keywords: 'world clock meeting utc gmt' },
    { id: 'datecalc', name: 'Date calculator', group: 'utilities', engine: 'js', icon: 'calendar-days', desc: 'Days between two dates, weekdays, or a date plus or minus days.', keywords: 'days between deadline countdown' },
    { id: 'qr', name: 'QR code maker', group: 'utilities', also: ['social'], engine: 'js', icon: 'qr-code', desc: 'A QR code for a link or text, saved as PNG or SVG.', keywords: 'qrcode barcode link' },
    { id: 'filesize', name: 'Video size calculator', group: 'utilities', also: ['video'], engine: 'js', icon: 'hard-drive', desc: 'File size from length and bitrate, or the bitrate for a target size.', keywords: 'bitrate mbps storage estimate' },
    { id: 'timecode', name: 'Timecode & frames', group: 'utilities', also: ['video'], engine: 'js', icon: 'timer', desc: 'Convert between timecode, frames and seconds at any frame rate.', keywords: 'fps frames smpte' },
    { id: 'stopwatch', name: 'Stopwatch & timer', group: 'utilities', engine: 'js', icon: 'alarm-clock', desc: 'Time a take or count down to a start, with laps.', keywords: 'countdown clock lap' },
    { id: 'colour', name: 'Colour converter', group: 'utilities', engine: 'js', icon: 'palette', desc: 'HEX, RGB and HSL, with contrast against white and black.', keywords: 'color hex rgb hsl contrast' },
    { id: 'picker', name: 'Random picker', group: 'utilities', engine: 'js', icon: 'dices', desc: 'Pick a winner from a list, flip a coin or roll dice.', keywords: 'giveaway random choose dice coin' }
  ];

  const byId = new Map(list.map(t => [t.id, t]));
  const kindsOf = t => t.kinds || { video: ['video'], image: ['image'], audio: ['audio', 'video'], pdf: ['pdf'] }[t.group] || null;
  const inGroup = (t, g) => !t.hidden && (t.group === g || (t.also || []).includes(g));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Settings for registry tools, in the same markup the older tools use (shell.js reads every input by id).
  function optionsHtml(id) {
    const t = byId.get(id); if (!t || !t.options) return null;
    return t.options.map(o => {
      if (o.type === 'select') return '<label>' + esc(o.label) + '<select class="v-select" id="' + o.id + '">' + o.options.map(x => '<option>' + esc(x) + '</option>').join('') + '</select></label>';
      if (o.type === 'check') return '<label class="v-check">' + esc(o.label) + '<input id="' + o.id + '" type="checkbox"' + (o.value ? ' checked' : '') + '></label>';
      if (o.type === 'number') return '<label>' + esc(o.label) + '<input class="v-input" id="' + o.id + '" type="number" value="' + o.value + '" min="' + o.min + '" max="' + o.max + '" step="' + (o.step || 1) + '"></label>';
      if (o.type === 'range') return '<label>' + esc(o.label) + ' <output id="' + o.id + '-value">' + o.value + o.unit + '</output><input id="' + o.id + '" type="range" min="' + o.min + '" max="' + o.max + '" value="' + o.value + '" style="width:100%" data-unit="' + esc(o.unit) + '"></label>';
      return '<label>' + esc(o.label) + '<input class="v-input" id="' + o.id + '" value="' + esc(o.value) + '" placeholder="' + esc(o.placeholder) + '"></label>';
    }).join('');
  }
  // Recent and Favourites are kept on this Mac (window storage).
  const read = k => { try { return JSON.parse(localStorage.getItem(k) || '[]').filter(id => byId.has(id)); } catch { return []; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const recent = () => read('vv-tools-recent');
  const favourites = () => read('vv-tools-favourites');
  const used = id => { if (byId.has(id)) write('vv-tools-recent', [id, ...recent().filter(x => x !== id)].slice(0, 12)); };
  const toggleFavourite = id => { const f = favourites(), on = !f.includes(id); write('vv-tools-favourites', on ? [...f, id] : f.filter(x => x !== id)); return on; };
  // Search: every word must appear in the name, description, group or keywords; name matches rank first.
  function search(q) {
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const shown = list.filter(t => !t.hidden);
    if (!words.length) return shown;
    return shown.map(t => {
      const g = groups.find(x => x.id === t.group), name = t.name.toLowerCase(), hay = [name, t.desc, g?.name, t.keywords, (t.also || []).join(' ')].join(' ').toLowerCase();
      if (!words.every(w => hay.includes(w))) return null;
      return { t, score: words.reduce((n, w) => n + (name.startsWith(w) ? 4 : name.includes(w) ? 2 : 0), 0) };
    }).filter(Boolean).sort((a, b) => b.score - a.score).map(x => x.t);
  }
  globalThis.TOOLS_R5 = { groups, list, byId: id => byId.get(id), kindsOf, inGroup, optionsHtml, recent, favourites, used, toggleFavourite, search, isGroup: id => groups.some(g => g.id === id) };
})();
