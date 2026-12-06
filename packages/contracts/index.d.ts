export type Provider = "openai" | "anthropic" | "deepseek";
export interface Breakdown {
  layout: string;
  typography: string;
  palette: string[];
  spacing: string;
  imagery: string;
  components: string;
  responsive: string;
  prompt: string;
}
export interface Clip {
  id: string;
  title: string;
  source: string;
  section: string;
  image: string;
  created: string;
  provider?: string;
  analysis?: Breakdown;
  error?: string;
  example?: boolean;
}
