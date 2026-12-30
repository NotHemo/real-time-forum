package websocket

import (
	"encoding/json"
	"sync"
	"time"

	"rt-forum/services"
)

type IncomingMessage struct {
	Type       string `json:"type"`
	ReceiverID string `json:"receiver_id"`
	Content    string `json:"content"`
	On         bool   `json:"on"`
}

type OutgoingMessage struct {
	Type         string `json:"type"`
	FromID       string `json:"from_id,omitempty"`
	FromNickname string `json:"from_nickname,omitempty"`
	UserID       string `json:"user_id,omitempty"`
	Nickname     string `json:"nickname,omitempty"`
	Content      string `json:"content,omitempty"`
	CreatedAt    string `json:"created_at,omitempty"`
	On           *bool  `json:"on,omitempty"`
	PostTitle    string `json:"post_title,omitempty"`
	PostNickname string `json:"post_nickname,omitempty"`
}

type Hub struct {
	mu         sync.RWMutex
	clients    map[string]*Client
	register   chan *Client
	unregister chan *Client
}

func NewHub() *Hub {
	return &Hub{
		clients:    make(map[string]*Client),
		register:   make(chan *Client),
		unregister: make(chan *Client),
	}
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			old := h.clients[client.UserID]
			h.clients[client.UserID] = client
			h.mu.Unlock()
			// A newer login for this account kicks the previous connection.
			if old != nil {
				old.kick()
			}
			h.broadcastStatus("user_online", client.UserID, client.Nickname)

		case client := <-h.unregister:
			h.mu.Lock()
			current, ok := h.clients[client.UserID]
			removed := ok && current == client
			if removed {
				delete(h.clients, client.UserID)
			}
			h.mu.Unlock()
			client.closeSend()
			if removed {
				h.broadcastStatus("user_offline", client.UserID, client.Nickname)
			}
		}
	}
}

// kick notifies the client its session was replaced by a newer login, then
func (c *Client) kick() {
	payload, _ := json.Marshal(OutgoingMessage{Type: "session_replaced"})
	c.closeOnce.Do(func() {
		select {
		case c.Send <- payload:
		default:
		}
		close(c.Send)
	})
}

func (h *Hub) HandleMessage(sender *Client, raw []byte) {
	var msg IncomingMessage
	if err := json.Unmarshal(raw, &msg); err != nil {
		return
	}

	switch msg.Type {
	case "message":
		if msg.ReceiverID == "" || msg.Content == "" {
			return
		}

		if err := services.SaveMessage(sender.UserID, msg.ReceiverID, msg.Content); err != nil {
			return
		}

		payload, _ := json.Marshal(OutgoingMessage{
			Type:         "message",
			FromID:       sender.UserID,
			FromNickname: sender.Nickname,
			Content:      msg.Content,
			CreatedAt:    time.Now().UTC().Format(time.RFC3339),
		})

		h.mu.RLock()
		recipient, online := h.clients[msg.ReceiverID]
		h.mu.RUnlock()
		if online {
			select {
			case recipient.Send <- payload:
			default:
			}
		}

		select {
		case sender.Send <- payload:
		default:
		}

	case "typing":
		if msg.ReceiverID == "" {
			return
		}

		on := msg.On
		payload, _ := json.Marshal(OutgoingMessage{
			Type:   "typing",
			FromID: sender.UserID,
			On:     &on,
		})

		h.mu.RLock()
		recipient, online := h.clients[msg.ReceiverID]
		h.mu.RUnlock()
		if online {
			select {
			case recipient.Send <- payload:
			default:
			}
		}
	}
}

func (h *Hub) BroadcastPost(senderID, title, nickname string) {
	payload, _ := json.Marshal(OutgoingMessage{
		Type:         "post",
		FromID:       senderID,
		PostTitle:    title,
		PostNickname: nickname,
	})

	h.mu.RLock()
	defer h.mu.RUnlock()
	for id, client := range h.clients {
		if id == senderID {
			continue
		}
		select {
		case client.Send <- payload:
		default:
		}
	}
}

func (h *Hub) IsOnline(userID string) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	_, ok := h.clients[userID]
	return ok
}

func (h *Hub) broadcastStatus(eventType, userID, nickname string) {
	payload, _ := json.Marshal(OutgoingMessage{
		Type:     eventType,
		UserID:   userID,
		Nickname: nickname,
	})

	h.mu.RLock()
	defer h.mu.RUnlock()
	for id, client := range h.clients {
		if id == userID {
			continue
		}
		select {
		case client.Send <- payload:
		default:
		}
	}
}
