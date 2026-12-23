// Business types: the words used in customer questions, the Hindi wording, and the schema.org type.
export const categories = {
  clinic: { label: 'Clinic or hospital', word: 'clinic', hindi: 'clinic', schema: 'MedicalClinic', health: true },
  dental: { label: 'Dental clinic', word: 'dental clinic', hindi: 'dentist', schema: 'Dentist', health: true },
  eye: { label: 'Eye hospital', word: 'eye hospital', hindi: 'aankhon ka hospital', schema: 'MedicalClinic', health: true },
  diagnostic: { label: 'Diagnostic lab', word: 'diagnostic lab', hindi: 'blood test lab', schema: 'DiagnosticLab', health: true },
  pharmacy: { label: 'Pharmacy', word: 'pharmacy', hindi: 'medical store', schema: 'Pharmacy', health: true },
  school: { label: 'School', word: 'school', hindi: 'school', schema: 'School' },
  coaching: { label: 'Coaching centre', word: 'coaching centre', hindi: 'coaching centre', schema: 'EducationalOrganization' },
  realestate: { label: 'Real estate', word: 'real estate developer', hindi: 'plot developer', schema: 'RealEstateAgent' },
  restaurant: { label: 'Restaurant', word: 'restaurant', hindi: 'restaurant', schema: 'Restaurant' },
  hall: { label: 'Wedding or function hall', word: 'function hall', hindi: 'shaadi hall', schema: 'EventVenue' },
  hotel: { label: 'Hotel', word: 'hotel', hindi: 'hotel', schema: 'Hotel' },
  salon: { label: 'Salon or spa', word: 'salon', hindi: 'salon', schema: 'BeautySalon' },
  gym: { label: 'Gym', word: 'gym', hindi: 'gym', schema: 'ExerciseGym' },
  shop: { label: 'Shop or store', word: 'shop', hindi: 'dukaan', schema: 'Store' },
  agency: { label: 'Service business', word: 'service provider', hindi: 'service', schema: 'LocalBusiness' },
};

export function getCategory(id) {
  return categories[id] || categories.agency;
}
