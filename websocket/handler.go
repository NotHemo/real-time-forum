package websocket

import (
	"net/http"

	gorilla "github.com/gorilla/websocket"
	"rt-forum/db"
	"rt-forum/services"
)

var upgrader = gorilla.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func ServeWS(hub *Hub, w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie("session_token")
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	userID, err := services.ValidateSession(cookie.Value)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	var nickname string
	db.DB.QueryRow("SELECT nickname FROM users WHERE id = ?", userID).Scan(&nickname)

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}

	client := &Client{
		Hub:      hub,
		UserID:   userID,
		Nickname: nickname,
		Conn:     conn,
		Send:     make(chan []byte, 256),
	}

	hub.register <- client

	go client.WritePump()
	go client.ReadPump()
}
