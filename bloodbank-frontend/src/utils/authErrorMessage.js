export default function authErrorMessage(error, action = "login") {
  const status = error?.response?.status;
  const responseData = error?.response?.data;

  if (!error?.response) {
    return error?.code === "ECONNABORTED"
      ? "The server took too long to respond. Please try again."
      : "Could not reach the BloodBank server. Check that it is running and try again.";
  }

  if (status === 400) {
    return responseData?.errors?.[0]?.msg || responseData?.error || "Check the information you entered and try again.";
  }
  if (status === 401) {
    return action === "login"
      ? "The email or password is incorrect."
      : "Your session is no longer valid. Please sign in again.";
  }
  if (status === 404) {
    return "The authentication endpoint was not found. Check the backend URL and make sure VITE_API_URL includes /api.";
  }
  if (status === 429) return "Too many attempts. Please wait a moment before trying again.";
  if (status >= 500) return "The server had a problem processing your request. Please try again shortly.";

  return responseData?.error || responseData?.message || "The request could not be completed. Please try again.";
}
