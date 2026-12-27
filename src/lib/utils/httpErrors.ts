export function getHttpErrorMessage(status: number): string {
  switch (status) {
    case 400:
      return "Something went wrong with your request. Please check your input and try again.";
    case 401:
      return "It seems something went wrong. Please try signing in again.";
    case 403:
      return "You don't have permission to perform this action. Please contact support if you believe this is an error.";
    case 404:
      return "The item you're looking for can't be found. Please check the URL or try a different search.";
    case 429:
      return "Too many requests. Please wait a moment and try again.";
    case 500:
      return "It seems something went wrong on our end. Please try again later.";
    case 502:
      return "The service is temporarily unavailable. Please try again in a few minutes.";
    case 503:
      return "The service is temporarily unavailable. Please try again in a few minutes.";
    default:
      return "It seems something went wrong. Please try again later.";
  }
}

export function getSourceCreationErrorMessage(status: number, rawMessage?: string): string {
  const message = (rawMessage ?? "").toLowerCase();

  if (status === 400) {
    if (message.includes("youtube")) {
      return "YouTube links aren't supported.";
    }
    if (message.includes("url") || message.includes("link")) {
      return "The link isn't a valid web address.";
    }
    return "This source couldn't be added. Check the details and try again.";
  }
  if (status === 401) return "Your session expired. Please sign in again.";
  if (status === 403) return "You don't have permission to add sources to this notebook.";
  if (status === 404) return "This notebook couldn't be found.";
  if (status === 413) return "The file is too large. Please choose a smaller file.";
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status >= 500) {
    return "The service is temporarily unavailable. Please try again in a few minutes.";
  }
  return "This source couldn't be added. Please try again.";
}
