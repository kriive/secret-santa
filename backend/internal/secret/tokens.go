package secret

import (
	"crypto/rand"
	"encoding/base64"
	"fmt"
)

const tokenByteLength = 16

// GenerateToken produces a URL-safe high-entropy capability token (22 chars).
func GenerateToken() (string, error) {
	buf := make([]byte, tokenByteLength)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("generate random token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}
