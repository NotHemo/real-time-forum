package models

type Post struct {
	PostNumber   int    `json:"post_number"`
	ID           string `json:"id"`
	UserID       string `json:"user_id"`
	Nickname     string `json:"nickname"`
	Email        string `json:"email"`
	Title        string `json:"title"`
	Content      string `json:"content"`
	Category     string `json:"category"`
	ImagePath    string `json:"image_path"`
	LikeCount    int    `json:"like_count"`
	DislikeCount int    `json:"dislike_count"`
	CommentCount int    `json:"comment_count"`
	CreatedAt    string `json:"created_at"`
	UserReaction int    `json:"user_reaction"`
}
