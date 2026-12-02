// Only retry failures for which removing the alternatives option may help.
// Authentication errors, service limits, transport failures and cancellation
// should immediately leave the race to the other pedestrian providers.
export class RouteOptionsError extends Error {}

export function checkRoutingResponse(response, provider) {
  if (response.ok) return;
  const ErrorType = [400, 422].includes(response.status) ? RouteOptionsError : Error;
  throw new ErrorType(provider + ' HTTP ' + response.status);
}

export async function requestWalkingOptions(request, alternatives, signal) {
  signal.throwIfAborted();
  try {
    return await request(alternatives, signal);
  } catch (error) {
    signal.throwIfAborted();
    if (!alternatives || !(error instanceof RouteOptionsError)) throw error;
    return request(false, signal);
  }
}
