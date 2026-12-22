# Operator credential source

For the public Compose overlay, create `operator-api-keys.json` in this
directory and set `OPERATOR_API_KEYS_FILE=./secrets/operator-api-keys.json` in
your local deployment environment. The file must be a JSON object mapping
operator IDs to long, unique credentials, for example:

```json
{"alice":"replace-with-a-generated-secret"}
```

This directory ignores credential files. Use your deployment secret manager to
populate the source file on the host, restrict its file permissions, and rotate
credentials there. Compose mounts it read-only at `/run/secrets/operator_api_keys`.
