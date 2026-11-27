import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { useSimClock } from './hooks/useSimClock';
import { useSimStore } from './store/useSimStore';
import Overview from './pages/Overview';
import Tutorial from './pages/Tutorial';
import AirportExplorer from './pages/AirportExplorer';
import TaxiSim from './pages/TaxiSim';
import FlightDeck from './pages/FlightDeck';
import RunwayIQ from './pages/RunwayIQ';
import FlightOperations from './pages/FlightOperations';
import ScenarioManager from './pages/ScenarioManager';
import AircraftDatabase from './pages/AircraftDatabase';
import AirportDatabase from './pages/AirportDatabase';
import Settings from './pages/Settings';

const PAGES: Record<string, () => JSX.Element> = {
  overview: Overview,
  tutorial: Tutorial,
  airport: AirportExplorer,
  taxisim: TaxiSim,
  flightdeck: FlightDeck,
  runwayiq: RunwayIQ,
  operations: FlightOperations,
  scenarios: ScenarioManager,
  aircraft: AircraftDatabase,
  airports: AirportDatabase,
  settings: Settings,
};

export default function App() {
  useSimClock();
  const activeModule = useSimStore((s) => s.activeModule);
  const Page = PAGES[activeModule] ?? Overview;

  return (
    <div className="flex h-screen overflow-hidden bg-navy-900">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1560px] p-4">
            <Page />
          </div>
        </main>
      </div>
    </div>
  );
}
