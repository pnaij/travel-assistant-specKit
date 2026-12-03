export type ItineraryItemType = "attraction" | "hotel" | "transport" | "dining";
export type ItineraryItemStatus = "proposed" | "confirmed" | "replaced" | "removed";
export type ItineraryStatus = "draft" | "confirmed";

export interface Budget {
  amount: number;
  currency: string;
  scope: "local";
}

export interface IntercityTransport {
  mode: string;
  costEstimate: number;
}

export interface ItineraryItem {
  id: string;
  day: number;
  type: ItineraryItemType;
  name: string;
  timeSlot: string;
  location: string;
  cost: number;
  status: ItineraryItemStatus;
  sourceRef?: string;
}

export interface Itinerary {
  id: string;
  destination: string;
  days: number;
  budget: Budget;
  intercityTransport?: IntercityTransport | null;
  status: ItineraryStatus;
  items: ItineraryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface ItinerarySummary {
  id: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}