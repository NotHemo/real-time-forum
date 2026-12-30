package handlers

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"

	"rt-forum/db"
	"rt-forum/middleware"
	"rt-forum/services"
	"rt-forum/utils"
)

type RegisterRequest struct {
	Nickname  string `json:"nickname"`
	FirstName string `json:"first_name"`
	LastName  string `json:"last_name"`
	Age       int    `json:"age"`
	Gender    string `json:"gender"`
	Email     string `json:"email"`
	Password  string `json:"password"`
}

var (
	nicknameRe = regexp.MustCompile(`^[a-zA-Z0-9_]{3,20}$`)
	nameRe     = regexp.MustCompile(`^[a-zA-Z][a-zA-Z '-]{0,49}$`)
	emailRe    = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)
)

// Registering Validation
func validateRegistration(req *RegisterRequest) string {
	switch {
	case !nicknameRe.MatchString(req.Nickname):
		return "Nickname must be 3-20 characters: letters, numbers, or underscores."
	case !nameRe.MatchString(req.FirstName):
		return "First name must be 1-20 letters."
	case !nameRe.MatchString(req.LastName):
		return "Last name must be 1-20 letters."
	case !emailRe.MatchString(req.Email):
		return "Please enter a valid email address."
	case req.Gender != "male" && req.Gender != "female":
		return "Please select a gender."
	case req.Age < 16 || req.Age > 120:
		return "Age must be between 16 and 120."
	case len(req.Password) < 8:
		return "Password must be at least 8 characters."
	case len(req.Password) > 72:
		return "Password must be at most 72 characters."
	}
	return ""
}

func RegisterHandler(w http.ResponseWriter, r *http.Request) {
	var req RegisterRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	req.Nickname = strings.ToLower(strings.TrimSpace(req.Nickname))
	req.FirstName = strings.TrimSpace(req.FirstName)
	req.LastName = strings.TrimSpace(req.LastName)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.Gender = strings.TrimSpace(req.Gender)
	req.Password = strings.TrimSpace(req.Password)

	if msg := validateRegistration(&req); msg != "" {
		utils.WriteError(w, http.StatusBadRequest, msg)
		return
	}

	if err := services.RegisterUser(req.Nickname, req.FirstName, req.LastName, req.Age, req.Gender, req.Email, req.Password); err != nil {
		utils.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	utils.WriteJSON(w, http.StatusCreated, "registered successfully")
}

type LoginRequest struct {
	Identifier string `json:"identifier"`
	Password   string `json:"password"`
}

func LoginHandler(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		utils.WriteError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	token, err := services.LoginUser(req.Identifier, strings.TrimSpace(req.Password))
	if err != nil {
		utils.WriteError(w, http.StatusUnauthorized, err.Error())
		return
	}
	// Set the Session Cookie
	http.SetCookie(w, &http.Cookie{
		Name:     "session_token",
		Value:    token,
		Expires:  time.Now().Add(24 * time.Hour),
		HttpOnly: true,
		Path:     "/",
	})

	utils.WriteJSON(w, http.StatusOK, "logged in successfully")
}

// clear session cookie and delete session from DB
func LogoutHandler(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie("session_token")
	if err == nil {
		services.DeleteSession(cookie.Value)
	}

	http.SetCookie(w, &http.Cookie{
		Name:     "session_token",
		Value:    "",
		Expires:  time.Unix(0, 0),
		MaxAge:   -1,
		HttpOnly: true,
		Path:     "/",
	})

	utils.WriteJSON(w, http.StatusOK, "logged out")
}

// check if the current session cookie is valid
func MeHandler(w http.ResponseWriter, r *http.Request) {
	userID := r.Context().Value(middleware.UserIDKey).(string)

	var nickname, firstName, lastName, email, gender string
	var age int

	err := db.DB.QueryRow(
		"SELECT nickname, first_name, last_name, age, gender, email FROM users WHERE id = ?",
		userID,
	).Scan(&nickname, &firstName, &lastName, &age, &gender, &email)

	if err != nil {
		utils.WriteError(w, http.StatusInternalServerError, "could not fetch user")
		return
	}

	utils.WriteJSON(w, http.StatusOK, map[string]any{
		"id":         userID,
		"nickname":   nickname,
		"first_name": firstName,
		"last_name":  lastName,
		"age":        age,
		"gender":     gender,
		"email":      email,
	})
}
