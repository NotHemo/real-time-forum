package db

import (
	"database/sql"
	"log"

	_ "github.com/mattn/go-sqlite3"
)

var DB *sql.DB

func InitDB() {
	var err error
	DB, err = sql.Open("sqlite3", "./forum.db")
	if err != nil {
		log.Fatal("DB Connection Error: ", err)
	}

	if err = DB.Ping(); err != nil {
		log.Fatal("DB Ping Error: ", err)
	}

	log.Println("Database Connected")
}

func CreateTables() {
	userTable := `
	CREATE TABLE IF NOT EXISTS users (
		id         TEXT PRIMARY KEY,
		nickname   TEXT UNIQUE NOT NULL,
		first_name TEXT NOT NULL,
		last_name  TEXT NOT NULL,
		age        INTEGER NOT NULL,
		gender     TEXT NOT NULL,
		email      TEXT UNIQUE NOT NULL,
		password   TEXT NOT NULL
	);`

	postTable := `
	CREATE TABLE IF NOT EXISTS posts (
		id         TEXT PRIMARY KEY,
		user_id    TEXT,
		title      TEXT,
		content    TEXT,
		category   TEXT,
		image_path TEXT DEFAULT '',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);`

	postLikesTable := `
	CREATE TABLE IF NOT EXISTS post_likes (
		id      TEXT PRIMARY KEY,
		post_id TEXT,
		user_id TEXT,
		value   INTEGER,
		UNIQUE(post_id, user_id)
	);`

	commentTable := `
	CREATE TABLE IF NOT EXISTS comments (
		id         TEXT PRIMARY KEY,
		post_id    TEXT,
		user_id    TEXT,
		content    TEXT,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);`

	commentLikesTable := `
	CREATE TABLE IF NOT EXISTS comment_likes (
		id         TEXT PRIMARY KEY,
		comment_id TEXT,
		user_id    TEXT,
		value      INTEGER,
		UNIQUE(comment_id, user_id)
	);`

	messageTable := `
	CREATE TABLE IF NOT EXISTS messages (
		id          TEXT PRIMARY KEY,
		sender_id   TEXT,
		receiver_id TEXT,
		content     TEXT,
		created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
	);`

	sessionTable := `
	CREATE TABLE IF NOT EXISTS sessions (
		token   TEXT PRIMARY KEY,
		user_id TEXT,
		expiry  DATETIME DEFAULT CURRENT_TIMESTAMP,
		FOREIGN KEY (user_id) REFERENCES users(id)
	);`

	tables := []string{userTable, sessionTable, postTable, postLikesTable, commentTable, commentLikesTable, messageTable}

	for _, table := range tables {
		_, err := DB.Exec(table)
		if err != nil {
			log.Fatal("Error creating table:", err)
		}
	}

	log.Println("Tables created")
}
