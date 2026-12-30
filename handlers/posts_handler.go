package handlers

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"rt-forum/middleware"
	"rt-forum/services"
	wshub "rt-forum/websocket"

	"github.com/google/uuid"
)

type reactPostRequest struct {
	PostID string `json:"post_id"`
	Value  int    `json:"value"`
}

type PostHandler struct {
	Hub *wshub.Hub
}

func (h *PostHandler) Create(w http.ResponseWriter, r *http.Request) {
	// POST Only, 405 if not
	if r.Method != http.MethodPost {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// No large images (max 10 MB)
	if err := r.ParseMultipartForm(10 << 20); err != nil {
		http.Error(w, "Invalid form data", http.StatusBadRequest)
		return
	}

	title := r.FormValue("title")
	content := r.FormValue("content")
	category := r.FormValue("category")

	if title == "" || content == "" || category == "" {
		http.Error(w, "All fields are required", http.StatusBadRequest)
		return
	}

	// Get UserID, 401 if not found
	userID, ok := r.Context().Value(middleware.UserIDKey).(string)
	if !ok || userID == "" {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// optional image upload, 400 if invalid type, 500 if save fails
	var imagePath string
	file, header, fileErr := r.FormFile("image")
	if fileErr == nil {
		defer file.Close()
		ext := strings.ToLower(filepath.Ext(header.Filename))
		allowed := map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".svg": true}
		if !allowed[ext] {
			http.Error(w, "Invalid image type. Use jpg, jpeg, png, or svg", http.StatusBadRequest)
			return
		}
		if err := os.MkdirAll("./static/uploads", 0755); err != nil {
			http.Error(w, "Failed to save image", http.StatusInternalServerError)
			return
		}
		filename := uuid.New().String() + ext
		dest, err := os.Create("./static/uploads/" + filename)
		if err != nil {
			http.Error(w, "Failed to save image", http.StatusInternalServerError)
			return
		}
		defer dest.Close()
		if _, err := io.Copy(dest, file); err != nil {
			http.Error(w, "Failed to save image", http.StatusInternalServerError)
			return
		}
		imagePath = "/static/uploads/" + filename
	}

	// Create Post, 500 on err
	if err := services.CreatePost(userID, title, content, category, imagePath); err != nil {
		http.Error(w, "Failed to create post", http.StatusInternalServerError)
		return
	}

	// Broadcast to all connected users
	if nickname, err := services.GetNickname(userID); err == nil {
		h.Hub.BroadcastPost(userID, title, nickname)
	}

	// Success Response 201
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	response := map[string]string{
		"message": "Post created successfully",
	}
	json.NewEncoder(w).Encode(response)
}

func GetPostsHandler(w http.ResponseWriter, r *http.Request) {
	// GET Only, 405 if not
	if r.Method != http.MethodGet {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// Parse filter query params
	category := strings.TrimSpace(r.URL.Query().Get("category"))
	mine := r.URL.Query().Get("mine") == "1"
	liked := r.URL.Query().Get("liked") == "1"

	// Always try to get userID for user_reaction; required only for mine/liked
	var userID string
	if cookie, err := r.Cookie("session_token"); err == nil {
		userID, _ = services.ValidateSession(cookie.Value)
	}
	if (mine || liked) && userID == "" {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Get Posts, 500 on err
	posts, err := services.GetPosts(category, userID, mine, liked)
	if err != nil {
		http.Error(w, "Internal Server Error", http.StatusInternalServerError)
		return
	}

	// 200 OK
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(posts)
}

// react to post (like/dislike)
func ReactPostHandler(w http.ResponseWriter, r *http.Request) {
	// POST Only, 405 if not
	if r.Method != http.MethodPost {
		http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
		return
	}

	// Parse JSON body
	var req reactPostRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "Invalid Request Body", http.StatusBadRequest)
		return
	}

	// Validate input
	if req.PostID == "" || (req.Value != 1 && req.Value != -1) {
		http.Error(w, "post_id and valid value (1 or -1) are required", http.StatusBadRequest)
		return
	}

	// Get UserID, 401 if not found
	userID, ok := r.Context().Value(middleware.UserIDKey).(string)
	if !ok || userID == "" {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}

	// Save reaction, 500 on err
	if err := services.ReactPost(userID, req.PostID, req.Value); err != nil {
		http.Error(w, "Failed to react to post", http.StatusInternalServerError)
		return
	}

	// Success response 200
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]string{"message": "Post reaction saved"})
}