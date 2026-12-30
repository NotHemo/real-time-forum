package services

import (
	"database/sql"
	"rt-forum/db"
	"rt-forum/models"

	"github.com/google/uuid"
)

// create comment
func CreateComment(userID, postID, content string) error {
	// generate unique id
	commentID := uuid.New().String()
	// insert into DB
	_, err := db.DB.Exec(
		"INSERT INTO comments (id, post_id, user_id, content) VALUES (?, ?, ?, ?)",
		commentID, postID, userID, content,
	)
	return err
}

// get comments for a post.
func GetComments(postID, userID string) ([]models.Comment, error) {
	// get the newest first, join with users for nickname and email
	rows, err := db.DB.Query(`
		SELECT c.id, c.post_id, c.user_id, u.nickname, u.email, c.content,
			(SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.value = 1) AS like_count,
			(SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.value = -1) AS dislike_count,
			c.created_at,
			COALESCE((SELECT cl2.value FROM comment_likes cl2 WHERE cl2.comment_id = c.id AND cl2.user_id = ?), 0) AS user_reaction
		FROM comments c
		JOIN users u ON c.user_id = u.id
		WHERE c.post_id = ?
		ORDER BY c.created_at ASC`, userID, postID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	// loop and scan
	var comments []models.Comment
	for rows.Next() {
		var c models.Comment
		if err := rows.Scan(&c.ID, &c.PostID, &c.UserID, &c.Nickname, &c.Email, &c.Content, &c.LikeCount, &c.DislikeCount, &c.CreatedAt, &c.UserReaction); err != nil {
			return nil, err
		}
		comments = append(comments, c)
	}
	return comments, nil
}

// react to comment (like/dislike)
func ReactComment(userID, commentID string, value int) error {
	// check if user already reacted to this comment
	var currentValue int
	err := db.DB.QueryRow("SELECT value FROM comment_likes WHERE comment_id = ? AND user_id = ?", commentID, userID).Scan(&currentValue)

	// no old reaction, insert new one
	if err == sql.ErrNoRows {
		reactionID := uuid.New().String()
		_, insertErr := db.DB.Exec(
			"INSERT INTO comment_likes (id, comment_id, user_id, value) VALUES (?, ?, ?, ?)",
			reactionID, commentID, userID, value,
		)
		return insertErr
	}

	if err != nil {
		return err
	}

	// same reaction clicked again -> remove reaction
	if currentValue == value {
		_, deleteErr := db.DB.Exec("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?", commentID, userID)
		return deleteErr
	}

	// switch from like to dislike (or opposite)
	_, updateErr := db.DB.Exec("UPDATE comment_likes SET value = ? WHERE comment_id = ? AND user_id = ?", value, commentID, userID)
	return updateErr
}
