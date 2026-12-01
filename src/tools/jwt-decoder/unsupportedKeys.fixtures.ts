/** Node.js の Ed448 と明示的な P-256 パラメーターで署名した検証用データ。公開鍵と署名だけを保持する。 */
export const UNSUPPORTED_KEYS = {
  "edToken": "eyJhbGciOiJFZERTQSJ9.e30.KFyBUZiaEfs2Om-ISDV-7yWPj5qQUDBWsz-X0fP7mmSbs2FcItTMKbo91nfy1xiiK38NsbEKZtQAgJMWFKeK5q5eRyCnEhaUs8XIX4nu6FzmWcgJVOBqLZ7DuOzKipF9KVpO7GaHILiGqyevxaJvpxIA",
  "edJwk": "{\"kty\":\"OKP\",\"crv\":\"Ed448\",\"x\":\"av_GLSEY1FGqhPcve29XXar6ed4n7fwnKIE6afde-q2vQHINmMtopHqx6fAGf59f0kod_XTYGEeA\"}",
  "edPem": "-----BEGIN PUBLIC KEY-----\nMEMwBQYDK2VxAzoAav/GLSEY1FGqhPcve29XXar6ed4n7fwnKIE6afde+q2vQHIN\nmMtopHqx6fAGf59f0kod/XTYGEeA\n-----END PUBLIC KEY-----\n",
  "ecToken": "eyJhbGciOiJFUzI1NiJ9.e30.3MavjQV375baGhcdqTVnlxABvZgIeDnrXNMuMkUPQsJsLaLOIErU7lTVP2qCFJrxi4JuPFrnyGS-ulL8z1Br0A",
  "ecPem": "-----BEGIN PUBLIC KEY-----\nMIIBSzCCAQMGByqGSM49AgEwgfcCAQEwLAYHKoZIzj0BAQIhAP////8AAAABAAAA\nAAAAAAAAAAAA////////////////MFsEIP////8AAAABAAAAAAAAAAAAAAAA////\n///////////8BCBaxjXYqjqT57PrvVV2mIa8ZR0GsMxTsPY7zjw+J9JgSwMVAMSd\nNgiG5wSTamZ44ROdJreBn36QBEEEaxfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5\nRdiYwpZP40Li/hp/m47n60p8D54WK84zV2sxXs7LtkBoN79R9QIhAP////8AAAAA\n//////////+85vqtpxeehPO5ysL8YyVRAgEBA0IABB9fZsrHtD8txjGheaU+vR0p\ncYkUrCN2u1NObZ1RZMZmd93CjNdBBZdOM1GRwTUK+AjtgHiEl8oa2qe7X/vv8HY=\n-----END PUBLIC KEY-----\n",
  "ecNamedPem": "-----BEGIN PUBLIC KEY-----\nMFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEH19myse0Py3GMaF5pT69HSlxiRSs\nI3a7U05tnVFkxmZ33cKM10EFl04zUZHBNQr4CO2AeISXyhrap7tf++/wdg==\n-----END PUBLIC KEY-----\n"
};
