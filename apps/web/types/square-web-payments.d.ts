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
  customerInitiated: boolean;
  sellerKeyedIn: boolean;
  billingContact: SquareBillingContact;
} & (
  | { intent: "CHARGE" | "CHARGE_AND_STORE"; amount: string; currencyCode: string }
  | { intent: "STORE" }
);

type SquareTokenResult = {
  status: "OK" | "Error" | "Invalid" | "Cancel" | "Unknown";
  token?: string;
  errors?: Array<{ message?: string; type?: string; field?: string }>;
};

type SquareCard = {
  attach(target: string | HTMLElement): Promise<void>;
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
