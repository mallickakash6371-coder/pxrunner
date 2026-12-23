# PX Runner

A 3D browser game built with Three.js. Pick a character, dodge obstacles and collect coins across Temple, Jungle, Snow and Lava.

[Play PX Runner](https://azitt90-pxrunner.vercel.app/)

[![PX Runner screenshot](preview.jpg)](https://azitt90-pxrunner.vercel.app/)

## Run locally

From the repository root, start a static server with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [localhost:8000](http://127.0.0.1:8000/) in a modern browser.

## Controls

| Action | Keyboard | Phone |
| --- | --- | --- |
| Switch lanes | Left or right arrow | Swipe sideways |
| Jump | Up arrow or Space | Swipe up |
| Slide | Down arrow | Swipe down |

Choose p(x)ROBO or baby Franklin, select a map and press **Play**. Open the leaderboard to see the top five scores.

## Score storage

The game keeps a local top five and connects to Supabase for shared scores. If the service is unavailable, the board falls back to local results. For your own deployment, configure your own project URL and public client key in main.js. Never put a service role key in a browser.

Review [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) before enabling writes. The client submits scores, so the board is for casual play. A competitive deployment should validate scores server-side and enforce player ownership.

Three.js is bundled with its [license](THREE-LICENSE.txt).
