type SquareBillingContact = {
  givenName?: string;
  familyName?: string;
  email?: string;
  phone?: string;
  addressLines?: string[];
  city?: string;
  state?: string;
  postalCode?: string;
  countryCode?: string;
};

type SquareVerificationDetails = {
  amount: string;
  currencyCode: string;
  intent: "CHARGE" | "STORE" | "CHARGE_AND_STORE";
  customerInitiated: boolean;
  sellerKeyedIn: boolean;
  billingContact: SquareBillingContact;
};

type SquareTokenResult = {
  status: "OK" | "Error" | "Invalid" | "Cancel" | "Unknown";
  token?: string;
  errors?: Array<{ message?: string; type?: string; field?: string }>;
};

type SquareCard = {
  attach(selector: string): Promise<void>;
  destroy(): Promise<void>;
  tokenize(
    verificationDetails?: SquareVerificationDetails,
  ): Promise<SquareTokenResult>;
};

type SquarePayments = {
  card(options?: Record<string, unknown>): Promise<SquareCard>;
};

type SquareWebPaymentsSDK = {
  payments(applicationId: string, locationId: string): Promise<SquarePayments>;
};

interface Window {
  Square?: SquareWebPaymentsSDK;
}
