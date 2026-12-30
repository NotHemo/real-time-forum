package services

import (
	"database/sql"
	"errors"
	"rt-forum/db"
	"rt-forum/utils"
	"strings"
	"time"

	"github.com/google/uuid"
)

func RegisterUser(nickname, firstName, lastName string, age int, gender, email, password string) error {
	var exists string

	err := db.DB.QueryRow("SELECT email FROM users WHERE email = ?", email).Scan(&exists)
	if err == nil {
		return errors.New("email already in use")
	}

	err = db.DB.QueryRow("SELECT nickname FROM users WHERE nickname = ?", nickname).Scan(&exists)
	if err == nil {
		return errors.New("nickname already taken")
	}

	hashedPassword, err := utils.HashPassword(password)
	if err != nil {
		return err
	}

	id := uuid.New().String()

	_, err = db.DB.Exec(
		"INSERT INTO users (id, nickname, first_name, last_name, age, gender, email, password) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
		id, nickname, firstName, lastName, age, gender, email, hashedPassword,
	)

	return err
}

func LoginUser(identifier, password string) (string, error) {
	var id, hashedPassword string

	// Nicknames and emails are stored lowercase, so match case-insensitively.
	identifier = strings.ToLower(strings.TrimSpace(identifier))

	err := db.DB.QueryRow("SELECT id, password FROM users WHERE email = ?", identifier).Scan(&id, &hashedPassword)
	if err == sql.ErrNoRows {
		err = db.DB.QueryRow("SELECT id, password FROM users WHERE nickname = ?", identifier).Scan(&id, &hashedPassword)
	}
	if err == sql.ErrNoRows {
		return "", errors.New("user not found")
	}
	if err != nil {
		return "", err
	}

	if err = utils.CheckPassword(hashedPassword, password); err != nil {
		return "", errors.New("invalid password")
	}

	// Enforce a single active session per account: logging in anywhere
	if _, err = db.DB.Exec("DELETE FROM sessions WHERE user_id = ?", id); err != nil {
		return "", err
	}

	sessionToken := uuid.New().String()
	expiry := time.Now().Add(24 * time.Hour)

	_, err = db.DB.Exec(
		"INSERT INTO sessions (token, user_id, expiry) VALUES (?, ?, ?)",
		sessionToken, id, expiry,
	)
	if err != nil {
		return "", err
	}

	return sessionToken, nil
}

func ValidateSession(token string) (string, error) {
	var userID string
	var expiry time.Time

	err := db.DB.QueryRow("SELECT user_id, expiry FROM sessions WHERE token = ?", token).Scan(&userID, &expiry)
	if err != nil {
		return "", err
	}

	if time.Now().After(expiry) {
		db.DB.Exec("DELETE FROM sessions WHERE token = ?", token)
		return "", errors.New("session expired")
	}

	return userID, nil
}

// delete session from DB (logout)
func DeleteSession(token string) error {
	_, err := db.DB.Exec("DELETE FROM sessions WHERE token = ?", token)
	return err
}

func GetNickname(userID string) (string, error) {
	var nickname string
	err := db.DB.QueryRow("SELECT nickname FROM users WHERE id = ?", userID).Scan(&nickname)
	return nickname, err
}
