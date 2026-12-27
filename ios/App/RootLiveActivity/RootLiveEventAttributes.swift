import Foundation
import ActivityKit
import AppIntents

@available(iOS 16.1, *)
public struct RootLiveEventAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        /// "before_start" | "started_away" | "dancing"
        public var mode: String
        public var headerTitle: String
        public var stepsCount: Int
        public var subtitle: String
        public var footerLabel: String
        public var eventStartEpochMs: Double
        public var thumbnailBase64: String?
        /// true mientras se leen los pasos después de tocar el flyer (`RootRefreshStepsIntent`): muestra las flechas
        /// sobre el flyer. Opcional para que se puedan leer los estados que guardó un build anterior.
        public var refreshing: Bool?
        /// "Buscar a la crew" con el teléfono bloqueado: "Mathi te está buscando · 8 m". Lo pone el nativo
        /// (`RootFinderBackground`), no la página. Opcional por los estados guardados de builds anteriores.
        public var crewLine: String?
        /// Adónde va el toque mientras se muestra `crewLine` (deep link, ej. "root://crews/<id>/find?u=<userId>").
        public var crewLink: String?
        /// Hora de fin de la fiesta (ms epoch). Es también el `staleDate`: a esa hora iOS vuelve a dibujar el banner,
        /// aunque la app esté cerrada, y pasa a "La fiesta terminó". Opcional por los estados de builds anteriores.
        public var eventEndEpochMs: Double?

        public var eventEnd: Date? {
            eventEndEpochMs.map { Date(timeIntervalSince1970: $0 / 1000.0) }
        }

        public init(
            mode: String,
            headerTitle: String,
            stepsCount: Int,
            subtitle: String,
            footerLabel: String,
            eventStartEpochMs: Double,
            thumbnailBase64: String? = nil,
            refreshing: Bool? = nil,
            crewLine: String? = nil,
            crewLink: String? = nil,
            eventEndEpochMs: Double? = nil
        ) {
            self.mode = mode
            self.headerTitle = headerTitle
            self.stepsCount = stepsCount
            self.subtitle = subtitle
            self.footerLabel = footerLabel
            self.eventStartEpochMs = eventStartEpochMs
            self.thumbnailBase64 = thumbnailBase64
            self.refreshing = refreshing
            self.crewLine = crewLine
            self.crewLink = crewLink
            self.eventEndEpochMs = eventEndEpochMs
        }
    }

    public var eventId: String
    public var eventTitle: String
    public var startHourLabel: String
    public var venueLabel: String
    public var thumbnailBase64: String?

    public init(
        eventId: String,
        eventTitle: String,
        startHourLabel: String,
        venueLabel: String,
        thumbnailBase64: String? = nil
    ) {
        self.eventId = eventId
        self.eventTitle = eventTitle
        self.startHourLabel = startHourLabel
        self.venueLabel = venueLabel
        self.thumbnailBase64 = thumbnailBase64
    }
}

/// Tocar el flyer de la Live Activity (pantalla de bloqueo) actualiza los pasos sin abrir la app.
///
/// Este archivo está en los dos targets: la extensión dibuja el botón y la app corre la acción. Por ser un
/// `LiveActivityIntent`, iOS ejecuta `perform()` en el proceso de la app: la despierta unos segundos en segundo
/// plano (sin mostrarla), lee el podómetro y vuelve a suspenderla. `RootLiveStepsRefresher` es el de la app
/// (`SceneDelegate.swift`); el de la extensión (`RootLiveActivityWidget.swift`) no hace nada y no se llama.
@available(iOS 17.0, *)
struct RootRefreshStepsIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Actualizar pasos"
    static var description = IntentDescription("Actualiza los pasos de la fiesta en la pantalla de bloqueo.")
    /// Solo existe como botón de la Live Activity: no aparece en Atajos ni en Spotlight.
    static var isDiscoverable: Bool = false

    @Parameter(title: "Evento")
    var eventId: String

    init() {}

    init(eventId: String) {
        self.eventId = eventId
    }

    func perform() async throws -> some IntentResult {
        await RootLiveStepsRefresher.refresh(eventId: eventId)
        return .result()
    }
}
