package models

type Comment struct {
	ID           string `json:"id"`
	PostID       string `json:"post_id"`
	UserID       string `json:"user_id"`
	Nickname     string `json:"nickname"`
	Email        string `json:"email"`
	Content      string `json:"content"`
	LikeCount    int    `json:"like_count"`
	DislikeCount int    `json:"dislike_count"`
	CreatedAt    string `json:"created_at"`
	UserReaction int    `json:"user_reaction"`
}
