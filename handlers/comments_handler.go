package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"rt-forum/middleware"
	"rt-forum/models"
	"rt-forum/services"
)

// For fetching comments of a post
func GetCommentsHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
	if len(parts) < 4 || parts[3] != "comments" {
		http.Error(w, "Not Found", http.StatusNotFound)
		return
	}
	postID := parts[2]

	var userID string
	if cookie, err := r.Cookie("session_token"); err == nil {
		userID, _ = services.ValidateSession(cookie.Value)
	}

	comments, err := services.GetComments(postID, userID)
	if err != nil {
		http.Error(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	if comments == nil {
		comments = []models.Comment{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(comments)
}

type createCommentRequest struct {
	PostID  string `json:"post_id"`
	Content string `json:"content"`
}

type reactCommentRequest struct {
	CommentID string `json:"comment_id"`
	Value     int    `json:"value"`
}

func CreateCommentHandler(w http.ResponseWriter, r *http.Request) {
	// POST Only, 405 if not
	if r.Method != http.MethodPost {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// Parse JSON body
	var req createCommentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid Request Body", http.StatusBadRequest)
		return
	}

	if req.PostID == "" {
		http.Error(w, "post_id is required", http.StatusBadRequest)
		return
	}

	if req.Content == "" {
		http.Error(w, "you can't create an empty comment", http.StatusBadRequest)
		return
	}

	// Get UserID, 401 if not found
	userID, ok := r.Context().Value(middleware.UserIDKey).(string)
	if !ok || userID == "" {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Create comment, 500 if fails
	if err := services.CreateComment(userID, req.PostID, req.Content); err != nil {
		http.Error(w, "Failed to create comment", http.StatusInternalServerError)
		return
	}

	// Success response 201
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"message": "Comment created successfully"})
}

// react to comment (like/dislike)
func ReactCommentHandler(w http.ResponseWriter, r *http.Request) {
	// POST Only, 405 if not
	if r.Method != http.MethodPost {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// Parse JSON body
	var req reactCommentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid Request Body", http.StatusBadRequest)
		return
	}

	// Validate input
	if req.CommentID == "" || (req.Value != 1 && req.Value != -1) {
		http.Error(w, "comment_id and valid value (1 or -1) are required", http.StatusBadRequest)
		return
	}

	// Get UserID, 401 if not found
	userID, ok := r.Context().Value(middleware.UserIDKey).(string)
	if !ok || userID == "" {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Save reaction, 500 on err
	if err := services.ReactComment(userID, req.CommentID, req.Value); err != nil {
		http.Error(w, "Failed to react to comment", http.StatusInternalServerError)
		return
	}

	// Success response 200
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]string{"message": "Comment reaction saved"})
}
