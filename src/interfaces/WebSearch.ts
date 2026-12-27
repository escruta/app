export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  siteName?: string;
  publishedDate?: string;
}

export interface WebSearchResponse {
  results: WebSearchResult[];
}
