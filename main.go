package main

import (
	"fmt"
	"net/http"
	"os"
	"strings"

	"rt-forum/db"
	"rt-forum/handlers"
	"rt-forum/middleware"
	"rt-forum/services"
	wshub "rt-forum/websocket"
)

func isKnownPage(path string) bool {
	switch path {
	case "/", "/home", "/login", "/register":
		return true
	}
	if rest, ok := strings.CutPrefix(path, "/post/"); ok {
		return rest != "" && !strings.Contains(rest, "/")
	}
	return false
}

func serveSPA(w http.ResponseWriter, found bool) {
	html, err := os.ReadFile("./static/index.html")
	if err != nil {
		http.Error(w, "internal server error", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	if !found {
		w.WriteHeader(http.StatusNotFound)
	}
	w.Write(html)
}

func main() {
	db.InitDB()
	db.CreateTables()

	hub := wshub.NewHub()
	go hub.Run()

	msgHandler  := &handlers.MessageHandler{Hub: hub}
	postHandler := &handlers.PostHandler{Hub: hub}

	mux := http.NewServeMux()

	// Auth GET serves the SPA; POST hits the API
	mux.HandleFunc("/register", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			http.ServeFile(w, r, "./static/index.html")
			return
		}
		handlers.RegisterHandler(w, r)
	})
	mux.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			http.ServeFile(w, r, "./static/index.html")
			return
		}
		handlers.LoginHandler(w, r)
	})
	mux.HandleFunc("/logout", handlers.LogoutHandler)
	mux.Handle("/api/me", middleware.AuthMiddleware(http.HandlerFunc(handlers.MeHandler)))

	// Posts & comments
	mux.Handle("/api/posts/create", middleware.AuthMiddleware(http.HandlerFunc(postHandler.Create)))
	mux.Handle("/api/posts/react", middleware.AuthMiddleware(http.HandlerFunc(handlers.ReactPostHandler)))
	mux.HandleFunc("/api/posts", handlers.GetPostsHandler)
	mux.HandleFunc("/api/posts/", handlers.GetCommentsHandler)
	mux.Handle("/api/comments/create", middleware.AuthMiddleware(http.HandlerFunc(handlers.CreateCommentHandler)))
	mux.Handle("/api/comments/react", middleware.AuthMiddleware(http.HandlerFunc(handlers.ReactCommentHandler)))

	// Messaging & WebSocket
	mux.Handle("/api/messages/", middleware.AuthMiddleware(http.HandlerFunc(msgHandler.History)))
	mux.Handle("/api/users", middleware.AuthMiddleware(http.HandlerFunc(msgHandler.Users)))
	mux.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		wshub.ServeWS(hub, w, r)
	})

	fileServer := http.FileServer(http.Dir("./static"))
	mux.Handle("/static/", http.StripPrefix("/static", fileServer))

	// Error pages and SPA routes
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			http.Error(w, "not found", http.StatusNotFound)
			return
		}
		found := isKnownPage(r.URL.Path)
		if rest, ok := strings.CutPrefix(r.URL.Path, "/post/"); ok && found {
			found = services.PostExists(rest)
		}
		serveSPA(w, found)
	})

	fmt.Println("Server started at http://localhost:8080/")
	http.ListenAndServe(":8080", mux)
}
