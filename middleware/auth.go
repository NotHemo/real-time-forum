package middleware

import (
    "context"
    "net/http"
    "rt-forum/services"
)

type contextKey string

const UserIDKey contextKey = "userID"

func AuthMiddleware(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        // 1. Get cookie
        cookie, err := r.Cookie("session_token")
        if err != nil {
            if err == http.ErrNoCookie {
                http.Error(w, "Unauthorized", http.StatusUnauthorized)
                return
            }
            http.Error(w, "Bad Request", http.StatusBadRequest)
            return
        }

        token := cookie.Value

        // 2. Validate Session
        userID, err := services.ValidateSession(token)
        if err != nil {
            http.Error(w, "Unauthorized", http.StatusUnauthorized)
            return
        }
		
		// 3. Add UserID to Context and proceed
        ctx := context.WithValue(r.Context(), UserIDKey, userID)
        next.ServeHTTP(w, r.WithContext(ctx))
    })
}
