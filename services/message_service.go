package services

import (
	"rt-forum/db"
	"rt-forum/models"

	"github.com/google/uuid"
)

func SaveMessage(senderID, receiverID, content string) error {
	id := uuid.New().String()
	_, err := db.DB.Exec(
		"INSERT INTO messages (id, sender_id, receiver_id, content) VALUES (?, ?, ?, ?)",
		id, senderID, receiverID, content,
	)
	return err
}

func GetHistory(userAID, userBID string, limit, offset int) ([]models.Message, error) {
	rows, err := db.DB.Query(`
		SELECT m.id, m.sender_id, u.nickname, m.receiver_id, m.content, m.created_at
		FROM messages m
		JOIN users u ON m.sender_id = u.id
		WHERE (m.sender_id = ? AND m.receiver_id = ?)
		   OR (m.sender_id = ? AND m.receiver_id = ?)
		ORDER BY m.created_at DESC
		LIMIT ? OFFSET ?`,
		userAID, userBID,
		userBID, userAID,
		limit, offset,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	messages := make([]models.Message, 0)
	for rows.Next() {
		var msg models.Message
		if err := rows.Scan(
			&msg.ID, &msg.SenderID, &msg.SenderNickname,
			&msg.ReceiverID, &msg.Content, &msg.CreatedAt,
		); err != nil {
			continue
		}
		messages = append(messages, msg)
	}
	return messages, nil
}
