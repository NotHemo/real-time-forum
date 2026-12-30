package models

type Message struct {
	ID             string `json:"id"`
	SenderID       string `json:"sender_id"`
	SenderNickname string `json:"sender_nickname"`
	ReceiverID     string `json:"receiver_id"`
	Content        string `json:"content"`
	CreatedAt      string `json:"created_at"`
}
