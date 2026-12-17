import { useState, useEffect } from 'react';

/**
 * useGeolocation — Wrapper around browser navigator.geolocation
 * Default location is Kedarnath Temple (30.7346, 79.0669) if rejected or unavailable
 * @returns {Object} { location: { lat, lng }, error, isLoading }
 */
export function useGeolocation() {
  const [location, setLocation] = useState({ lat: 30.7346, lng: 79.0669 }); // Default Kedarnath Temple
  const supported = typeof navigator !== 'undefined' && !!navigator.geolocation;
  const [error, setError] = useState(supported ? null : 'Geolocation is not supported by your browser');
  const [isLoading, setIsLoading] = useState(supported);

  useEffect(() => {
    if (!supported) return;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setIsLoading(false);
      },
      (err) => {
        console.warn('Geolocation error:', err.message, 'Using default location.');
        setError(err.message);
        setIsLoading(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 5000,
        maximumAge: 0,
      }
    );
  }, [supported]);

  return { location, error, isLoading };
}
