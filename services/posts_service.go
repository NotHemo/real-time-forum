package services

import (
	"database/sql"
	"rt-forum/db"
	"rt-forum/models"
	"strings"

	"github.com/google/uuid"
)

// create post
func CreatePost(userID, title, content, category, imagePath string) error {
	// generate unique id
	postID := uuid.New().String()
	// insert into DB
	_, err := db.DB.Exec(
		"INSERT INTO posts (id, user_id, title, content, category, image_path) VALUES (?, ?, ?, ?, ?, ?)",
		postID, userID, title, content, category, imagePath,
	)
	return err
}

// check if post exists by id or rowid (for /post/<id> route)
func PostExists(param string) bool {
	var exists int
	err := db.DB.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM posts WHERE CAST(rowid AS TEXT) = ? OR id = ?)",
		param, param,
	).Scan(&exists)
	return err == nil && exists == 1
}

// get all posts with optional filters
func GetPosts(category, userID string, mine, liked bool) ([]models.Post, error) {
	// get newest first, join with users for nickname and email
	query := `
		SELECT p.rowid, p.id, p.user_id, u.nickname, u.email, p.title, p.content, p.category, p.image_path,
			(SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id AND pl.value = 1) AS like_count,
			(SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id AND pl.value = -1) AS dislike_count,
			(SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
			p.created_at,
			COALESCE((SELECT pl2.value FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = ?), 0) AS user_reaction
		FROM posts p
		JOIN users u ON p.user_id = u.id`

	var whereClauses []string
	// First arg is userID for the user_reaction subquery in SELECT
	args := []interface{}{userID}

	// support multiple comma-separated categories (OR logic)
	if category != "" {
		cats := strings.Split(category, ",")
		var catClauses []string
		for _, c := range cats {
			c = strings.TrimSpace(c)
			if c != "" {
				catClauses = append(catClauses, "p.category LIKE ?")
				args = append(args, "%"+c+"%")
			}
		}
		if len(catClauses) > 0 {
			whereClauses = append(whereClauses, "("+strings.Join(catClauses, " OR ")+")")
		}
	}

	if mine {
		whereClauses = append(whereClauses, "p.user_id = ?")
		args = append(args, userID)
	}

	if liked {
		whereClauses = append(whereClauses, "EXISTS (SELECT 1 FROM post_likes pl2 WHERE pl2.post_id = p.id AND pl2.user_id = ? AND pl2.value = 1)")
		args = append(args, userID)
	}

	if len(whereClauses) > 0 {
		query += " WHERE " + strings.Join(whereClauses, " AND ")
	}

	query += " ORDER BY p.created_at DESC"

	rows, err := db.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	// loop and scan
	posts := []models.Post{}
	for rows.Next() {
		var post models.Post
		err := rows.Scan(&post.PostNumber, &post.ID, &post.UserID, &post.Nickname, &post.Email, &post.Title, &post.Content, &post.Category, &post.ImagePath, &post.LikeCount, &post.DislikeCount, &post.CommentCount, &post.CreatedAt, &post.UserReaction)
		if err != nil {
			return nil, err
		}
		posts = append(posts, post)
	}
	return posts, nil
}

// react to post (like/dislike)
func ReactPost(userID, postID string, value int) error {
	// check if user already reacted to this post
	var currentValue int
	err := db.DB.QueryRow("SELECT value FROM post_likes WHERE post_id = ? AND user_id = ?", postID, userID).Scan(&currentValue)

	// no old reaction, insert new one
	if err == sql.ErrNoRows {
		reactionID := uuid.New().String()
		_, insertErr := db.DB.Exec(
			"INSERT INTO post_likes (id, post_id, user_id, value) VALUES (?, ?, ?, ?)",
			reactionID, postID, userID, value,
		)
		return insertErr
	}

	if err != nil {
		return err
	}

	// same reaction clicked again -> remove reaction
	if currentValue == value {
		_, deleteErr := db.DB.Exec("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", postID, userID)
		return deleteErr
	}

	// switch from like to dislike (or opposite)
	_, updateErr := db.DB.Exec("UPDATE post_likes SET value = ? WHERE post_id = ? AND user_id = ?", value, postID, userID)
	return updateErr
}