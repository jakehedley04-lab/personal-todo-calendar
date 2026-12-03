// An error whose message is safe and useful to show to the user.
class ValidationError extends Error {
  constructor(msg) { super(msg); this.status = 400; this.expose = true; }
}

module.exports = { ValidationError };
