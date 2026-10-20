import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000',
  timeout: 15000,
  headers: {
    Accept: 'application/json',
  },
});

export type AnalyticsOverview = {
  total_customers: number;
  active_customers: number;
  churned_customers: number;
  churn_rate_percent: number;
  averages: {
    airtime_spend: number;
    data_usage_mb: number;
    call_minutes: number;
    sms_count: number;
    mobile_money_transactions: number;
    days_since_last_activity: number;
  };
};

export type RiskSummary = {
  total_customers: number;
  high_risk: number;
  medium_risk: number;
  low_risk: number;
  high_risk_percentage: number;
  medium_risk_percentage: number;
  low_risk_percentage: number;
};

export type RiskCustomer = {
  customer_id: string;
  customer_name?: string | null;
  churn_probability: number;
  prediction: number;
  risk_category: 'HIGH_RISK' | 'MEDIUM_RISK' | 'LOW_RISK';
  airtime_spend: number;
  data_usage_mb: number;
  call_minutes: number;
  sms_count: number;
  mobile_money_transactions: number;
  days_since_last_activity: number;
};

export type RiskHistoryEntry = {
  date: string;
  total_customers: number;
  high_risk: number;
  medium_risk: number;
  low_risk: number;
  average_churn_probability: number;
};

export type RiskHistory = {
  days_requested: number;
  days_with_predictions: number;
  history: RiskHistoryEntry[];
  note: string;
};

export type RiskMovementCustomer = {
  customer_id: string;
  previous_risk_category: string;
  current_risk_category: string;
  previous_probability: number;
  current_probability: number;
  probability_change: number;
  movement: 'INCREASING' | 'DECREASING' | 'UNCHANGED' | string;
};

export type RiskMovement = {
  customers_compared: number;
  increasing: number;
  decreasing: number;
  unchanged: number;
  customers: RiskMovementCustomer[];
};

export type UsageByRisk = Record<
  'high_risk' | 'medium_risk' | 'low_risk',
  {
    customer_count: number;
    average_airtime_spend: number;
    average_data_usage_mb: number;
    average_call_minutes: number;
    average_sms_count: number;
    average_mobile_money_transactions: number;
    average_days_since_last_activity: number;
  }
>;

export async function getAnalytics() {
  const response = await api.get<AnalyticsOverview>('/analytics');
  return response.data;
}

export async function getRiskSummary() {
  const response = await api.get<RiskSummary>('/analytics/risk');
  return response.data;
}

export async function getRiskCustomers(limit = 100) {
  const response = await api.get<{ total_customers: number; customers: RiskCustomer[] }>(
    '/analytics/risk/customers',
    { params: { limit } },
  );
  return response.data;
}

export async function getUsageAnalytics() {
  const response = await api.get<UsageByRisk>('/analytics/usage');
  return response.data;
}

export async function getRiskHistory(days = 30) {
  const response = await api.get<RiskHistory>('/analytics/trends/history', {
    params: { days },
  });
  return response.data;
}

export async function getRiskMovement(limit = 20) {
  const response = await api.get<RiskMovement>('/analytics/risk/movement', {
    params: { limit },
  });
  return response.data;
}


export type CsvValidationResult = {
  filename: string;
  records: number;
  columns: number;
  column_names: string[];
  missing_columns: string[];
  missing_values: number | null;
  valid: boolean;
};

export type BatchPredictionResult = {
  filename: string;
  total_customers: number;
  predictions_saved: number;
  high_risk: number;
  medium_risk: number;
  low_risk: number;
  output_file: string;
  model_version: string;
  message: string;
};

export async function uploadCustomerCsv(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post<CsvValidationResult>(
    '/data/upload',
    formData,
  );
  return response.data;
}

export async function runBatchPrediction(file: File) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await api.post<BatchPredictionResult>(
    '/predict/batch',
    formData,
  );
  return response.data;
}

export function getPredictionDownloadUrl(filename: string) {
  const base = (api.defaults.baseURL || '').replace(/\/$/, '');
  return `${base}/predict/download/${encodeURIComponent(filename)}`;
}

// Subscriber Registry types
export type SubscriberProfile = {
  customer_id?: string;
  phone_number: string | null;
  date_of_birth: string | null;
  tenure_months: number | null;
  customer_type: string | null;
  tariff_plan: string | null;
  region: string | null;
  subscription_date: string | null;
  created_at?: string;
  updated_at?: string;
};

export type SubscriberListItem = {
  customer_id: string;
  customer_name: string | null;
  created_at: string;
  profile: SubscriberProfile | null;
  profile_completed: boolean;
};

export type SubscriberSearchResult = {
  items: SubscriberListItem[];
  total: number;
  limit: number;
  offset: number;
};

export type SubscriberDetail = {
  customer_id: string;
  customer_name: string | null;
  created_at: string;
  profile: SubscriberProfile | null;
  usage: {
    airtime_spend: number;
    data_usage_mb: number;
    call_minutes: number;
    sms_count: number;
    mobile_money_transactions: number;
    days_since_last_activity: number;
    imported_at?: string;
  } | null;
  latest_prediction: {
    churn_probability: number;
    prediction: number;
    risk_category: 'HIGH_RISK' | 'MEDIUM_RISK' | 'LOW_RISK';
    predicted_at?: string;
  } | null;
};

export type SubscriberProfileUpdate = {
  phone_number: string | null;
  date_of_birth: string | null;
  tenure_months: number | null;
  customer_type: string | null;
  tariff_plan: string | null;
  region: string | null;
  subscription_date: string | null;
};

export async function searchSubscribers(search = '', limit = 50, offset = 0) {
  const response = await api.get<SubscriberSearchResult>('/customers', {
    params: { search, limit, offset },
  });
  return response.data;
}

export async function getSubscriber(customerId: string) {
  const response = await api.get<SubscriberDetail>(
    `/customers/${encodeURIComponent(customerId.trim())}`,
  );
  return response.data;
}

export async function saveSubscriberProfile(
  customerId: string,
  profile: Partial<SubscriberProfileUpdate>,
) {
  const response = await api.put<SubscriberDetail>(
    `/customers/${encodeURIComponent(customerId.trim())}/profile`,
    profile,
  );
  return response.data;
}


export type AssistantAnswer = {
  question: string;
  answer: string;
  data_basis: string;
};

export async function askAssistant(question: string) {
  const response = await api.post<AssistantAnswer>(
    '/assistant/ask',
    { question },
    { timeout: 120000 }
  );

  return response.data;
}