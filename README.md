# Real-time forum

A single-page forum with live private chat. The backend is Go with SQLite and WebSockets, and the frontend is plain JavaScript with no framework.

![Forum home page with sample data](docs/screenshot.png)

*Screenshot uses sample data.*

## What it does

- Register, then log in with an email or nickname. Passwords are hashed with bcrypt.
- Create posts with a category and an optional image, comment on them, and like or dislike both
- Filter by category, your own posts or posts you liked
- Send private messages that arrive instantly, with typing indicators and online status
- Get a live alert when someone publishes a new post
- One session per account: logging in somewhere else signs out the first device

## Run it

Needs Go 1.25 or newer and a C compiler such as GCC, because the SQLite driver uses cgo.

```sh
git clone https://github.com/NotHemo/real-time-forum.git
cd real-time-forum
go run .
```

Then open http://localhost:8080. The database is created on first start.

## Code layout

```
main.go       routes and server
handlers/     HTTP handlers
services/     database queries and rules
websocket/    hub, clients and live messages
middleware/   session check
db/           connection and tables
models/       data types
utils/        password and response helpers
static/       the single HTML page, CSS and JavaScript
```

## Team

Built by Mohammed Sami and amfardan at Reboot01.
