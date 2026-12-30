package handlers

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"rt-forum/db"
	"rt-forum/middleware"
	"rt-forum/services"
	"rt-forum/utils"
	wshub "rt-forum/websocket"
)

type MessageHandler struct {
	Hub *wshub.Hub
}

// websocket timestamps

func normalizeTimestamp(s string) string {
	if s == "" {
		return ""
	}
	if t, err := time.Parse("2006-01-02 15:04:05", s); err == nil {
		return t.UTC().Format(time.RFC3339)
	}
	return s
}

func (h *MessageHandler) History(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		utils.WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}

	currentUserID := r.Context().Value(middleware.UserIDKey).(string)

	otherUserID := strings.TrimPrefix(r.URL.Path, "/api/messages/")
	if otherUserID == "" {
		utils.WriteError(w, http.StatusBadRequest, "user id required")
		return
	}

	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		offset, _ = strconv.Atoi(o)
	}

	messages, err := services.GetHistory(currentUserID, otherUserID, 10, offset)
	if err != nil {
		utils.WriteError(w, http.StatusInternalServerError, "could not fetch messages")
		return
	}

	utils.WriteJSON(w, http.StatusOK, messages)
}

func (h *MessageHandler) Users(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		utils.WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}

	currentUserID := r.Context().Value(middleware.UserIDKey).(string)

	type UserItem struct {
		ID            string `json:"id"`
		Nickname      string `json:"nickname"`
		Online        bool   `json:"online"`
		LastMessage   string `json:"last_message"`
		LastSenderID  string `json:"last_sender_id"`
		LastMessageAt string `json:"last_message_at"`
	}

	seen := make(map[string]bool)
	result := make([]UserItem, 0)

	historyRows, err := db.DB.Query(`
		SELECT u.id, u.nickname,
			COALESCE((SELECT m2.content FROM messages m2
				WHERE (m2.sender_id = u.id AND m2.receiver_id = ?)
				   OR (m2.sender_id = ? AND m2.receiver_id = u.id)
				ORDER BY m2.created_at DESC LIMIT 1), '') AS last_content,
			COALESCE((SELECT m2.sender_id FROM messages m2
				WHERE (m2.sender_id = u.id AND m2.receiver_id = ?)
				   OR (m2.sender_id = ? AND m2.receiver_id = u.id)
				ORDER BY m2.created_at DESC LIMIT 1), '') AS last_sender_id,
			COALESCE((SELECT m2.created_at FROM messages m2
				WHERE (m2.sender_id = u.id AND m2.receiver_id = ?)
				   OR (m2.sender_id = ? AND m2.receiver_id = u.id)
				ORDER BY m2.created_at DESC LIMIT 1), '') AS last_at
		FROM users u
		JOIN messages m
		  ON (m.sender_id = u.id   AND m.receiver_id = ?)
		  OR (m.receiver_id = u.id AND m.sender_id   = ?)
		WHERE u.id != ?
		GROUP BY u.id
		ORDER BY MAX(m.created_at) DESC`,
		currentUserID, currentUserID,
		currentUserID, currentUserID,
		currentUserID, currentUserID,
		currentUserID, currentUserID,
		currentUserID,
	)
	if err == nil {
		defer historyRows.Close()
		for historyRows.Next() {
			var id, nickname, lastContent, lastSenderID, lastAt string
			if historyRows.Scan(&id, &nickname, &lastContent, &lastSenderID, &lastAt) == nil {
				seen[id] = true
				result = append(result, UserItem{id, nickname, h.Hub.IsOnline(id), lastContent, lastSenderID, normalizeTimestamp(lastAt)})
			}
		}
	}

	alphaRows, err := db.DB.Query(
		"SELECT id, nickname FROM users WHERE id != ? ORDER BY nickname ASC",
		currentUserID,
	)
	if err == nil {
		defer alphaRows.Close()
		for alphaRows.Next() {
			var id, nickname string
			if alphaRows.Scan(&id, &nickname) == nil && !seen[id] {
				result = append(result, UserItem{id, nickname, h.Hub.IsOnline(id), "", "", ""})
			}
		}
	}

	utils.WriteJSON(w, http.StatusOK, result)
}
