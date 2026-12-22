# What goes over the network

Nothing leaves the computer unless the person turns it on. These are every outbound connection, all over https:

| When | Host |
|---|---|
| The person connects an AI with their own key (Settings > AI and tools) | That provider's API only (Anthropic, OpenAI or Google) |
| The person connects ElevenLabs (sound effects, music, voice) with their own key | `api.elevenlabs.io` |
| The person connects Higgsfield (pictures, video) with their own key ID and secret | `api.higgsfield.ai`, plus the result links it returns |
| The person connects Magnific (sound, music, pictures, upscale) with their own key | `api.magnific.com`, plus the result links it returns |
| The person connects HeyGen (talking avatars) with their own key and makes an avatar video | `api.heygen.com`, plus the video link it returns |
| The person signs in to Magnific in the browser (Settings > AI and tools) | `auth.magnific.com` (device sign-in), then `api.magnific.com` |
| The person signs in to Higgsfield in the browser | `mcp.higgsfield.ai` and the sign-in server it names (`higgsfield.ai/_clerk`); the reply comes to a one-time listener on 127.0.0.1 |
| The person presses Generate or Draft in the editor's Generate tab | the chosen service's API above; inputs they picked from the project are sent with the request or to the upload link the service gives (Magnific keeps them in the person's own Magnific project) |
| The person or their assistant searches sounds online (`search_sounds` with `online`) | `api.openverse.org` gets the search words; a chosen sound is downloaded from the address Openverse returned (Freesound, Wikimedia and similar) |
| The person or their assistant reads a brand from a website (Settings > Edit styles > Brand kit > Read website, or `read_brand_website`) | That website, opened once in a hidden window with its own empty in-memory session (no cookies, no sign-ins, no downloads, no permissions, https only, never this computer or the local network), plus the logo picture it shows (https, at most 5 MB, an image) |
| The person adds a reference video from a link on Home | That link only, over https. A direct video file is downloaded by the app (it must answer as a video, at most 500 MB). A link that ends in a video file is downloaded by the app. Any other link (a YouTube, Instagram or Pinterest page, or another site yt-dlp reads) is fetched by the `yt-dlp` program that ships inside the app (one video, no playlist, up to 1080p and at most 500 MB); it contacts that site and its video servers. The file is kept in the app's `reference-links` folder |
| `"updateFeed"` is set in `package.json` | That JSON file |

Results from ElevenLabs, Higgsfield, Magnific and HeyGen are new files made for the person, so they cannot be hash-pinned like
downloads ([SECURITY.md](../SECURITY.md) rule 9). They are saved only inside the app's `generated` folder, over https, at most 2 GB each,
and then imported like any other file.

Online sounds are public-domain files picked from a search, so they cannot be hash-pinned either. Only CC0 and
public-domain results are asked for. A file is fetched over https from an address Openverse returned in that session,
may be at most 25 MB, must decode as audio, and is kept in the app's own `Online sounds` folder with a `credits.json`.
