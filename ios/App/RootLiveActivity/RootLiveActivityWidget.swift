import ActivityKit
import WidgetKit
import SwiftUI
import UIKit

@available(iOS 16.2, *)
private func decodeEventThumbnail(stateB64: String?, attrB64: String?) -> UIImage? {
    let raw = stateB64 ?? attrB64
    guard let b64 = raw, !b64.isEmpty, let data = Data(base64Encoded: b64) else {
        return nil
    }
    return UIImage(data: data)
}

/// Nombre del evento: una línea si entra; si no, hasta dos líneas, cortando entre palabras
/// (SwiftUI no parte una palabra salvo que sola no entre; en ese caso se achica la letra).
@available(iOS 16.2, *)
private struct RootEventTitle: View {
    let text: String

    var body: some View {
        Text(text.uppercased())
            .font(.system(size: 16, weight: .black))
            .foregroundColor(.white)
            .lineLimit(2)
            .minimumScaleFactor(0.6)
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
    }
}

@available(iOS 16.2, *)
struct RootLiveEventLockScreenView: View {
    let attributes: RootLiveEventAttributes
    let state: RootLiveEventAttributes.ContentState
    /// true cuando se muestra dentro de la Dynamic Island expandida: sin tarjeta propia (la isla ya es negra).
    var embedded: Bool = false
    /// iOS lo pone en true al llegar el `staleDate`, que es la hora de fin de la fiesta (vuelve a dibujar el banner
    /// aunque la app esté cerrada).
    var isStale: Bool = false

    private let cardBg = Color(red: 20.0 / 255.0, green: 20.0 / 255.0, blue: 22.0 / 255.0) // #141416
    private let obsidianBg = Color(red: 11.0 / 255.0, green: 13.0 / 255.0, blue: 16.0 / 255.0) // #0B0D10
    private let limeAcid = Color(red: 212.0 / 255.0, green: 1.0, blue: 0.0) // #D4FF00
    private let liveRed = Color(red: 255.0 / 255.0, green: 90.0 / 255.0, blue: 54.0 / 255.0) // #FF5A36
    private let subtitleGray = Color(red: 142.0 / 255.0, green: 142.0 / 255.0, blue: 147.0 / 255.0) // #8E8E93
    private let lineBorder = Color(red: 36.0 / 255.0, green: 36.0 / 255.0, blue: 40.0 / 255.0) // #242428

    private var formattedSteps: String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.groupingSeparator = "."
        return formatter.string(from: NSNumber(value: state.stepsCount)) ?? "\(state.stepsCount)"
    }

    private var startDate: Date {
        Date(timeIntervalSince1970: state.eventStartEpochMs / 1000.0)
    }

    private var thumbnailImage: UIImage? {
        decodeEventThumbnail(stateB64: state.thumbnailBase64, attrB64: attributes.thumbnailBase64)
    }

    /// El flyer actualiza los pasos solo en la fiesta y en la pantalla de bloqueo (no en la isla).
    private var canRefreshSteps: Bool {
        state.mode == "dancing" && !embedded
    }

    /// Pasó la hora de fin: "La fiesta terminó" en lugar de "En vivo". El banner se va al abrir la app.
    private var hasEnded: Bool {
        guard state.mode == "dancing", let end = state.eventEnd else { return false }
        return isStale || Date() >= end
    }

    private var isRefreshing: Bool {
        state.refreshing == true
    }

    private var flyer: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(obsidianBg)

            if let uiImage = thumbnailImage {
                Image(uiImage: uiImage)
                    .resizable()
                    .scaledToFill()
            } else {
                Image(systemName: "sparkles")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundColor(limeAcid)
            }

            // Mientras lee el sensor después del toque: flechas sobre el flyer oscurecido.
            if canRefreshSteps && isRefreshing {
                obsidianBg.opacity(0.72)
                Image(systemName: "arrow.clockwise")
                    .font(.system(size: 22, weight: .bold))
                    .foregroundColor(limeAcid)
            }
        }
        .frame(width: 68, height: 68)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    /// Circulito lima en la esquina del flyer: avisa que tocarlo actualiza los pasos.
    private var refreshBadge: some View {
        Image(systemName: "arrow.clockwise")
            .font(.system(size: 10, weight: .heavy))
            .foregroundColor(obsidianBg)
            .frame(width: 22, height: 22)
            .background(Circle().fill(limeAcid))
            .overlay(Circle().stroke(cardBg, lineWidth: 2))
            .offset(x: 5, y: 5)
            .opacity(isRefreshing ? 0 : 1)
    }

    /// "Buscar a la crew" con el teléfono bloqueado: "X te está buscando · N m" en lima (con link a Localizar) o, mientras
    /// la app comparte tu ubicación con la crew durante la fiesta, "Compartiendo con tu crew" más tenue (sin link).
    @ViewBuilder
    private var crewLineView: some View {
        if let crewLine = state.crewLine, !crewLine.isEmpty {
            let searching = state.crewLink?.isEmpty == false
            HStack(spacing: 5) {
                Image(systemName: searching ? "dot.radiowaves.left.and.right" : "location.fill")
                    .font(.system(size: searching ? 11 : 9, weight: .bold))
                Text(crewLine)
                    .font(.system(size: searching ? 13 : 12, weight: searching ? .bold : .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundColor(searching ? limeAcid : subtitleGray)
        }
    }

    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            // 1. Flyer cuadrado compacto. En la fiesta (iOS 17+) es el botón para actualizar los pasos.
            if #available(iOS 17.0, *), canRefreshSteps {
                Button(intent: RootRefreshStepsIntent(eventId: attributes.eventId)) {
                    flyer
                        .overlay(alignment: .bottomTrailing) { refreshBadge }
                }
                .buttonStyle(.plain)
            } else {
                flyer
            }

            // 2. Info central
            VStack(alignment: .leading, spacing: 4) {
                if state.mode == "dancing" {
                    // Estado 3 (Cuando ya ingresó): punto rojo con "En vivo" y abajo el nombre
                    if hasEnded {
                        Text("LA FIESTA TERMINÓ")
                            .font(.system(size: 13, weight: .black))
                            .foregroundColor(subtitleGray)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                    } else {
                        HStack(spacing: 6) {
                            Circle()
                                .fill(liveRed)
                                .frame(width: 8, height: 8)
                            Text("EN VIVO")
                                .font(.system(size: 14, weight: .black))
                                .foregroundColor(liveRed)
                        }
                    }

                    RootEventTitle(text: attributes.eventTitle)

                    crewLineView
                } else if state.mode == "started_away" {
                    // Estado 2 (Ya arrancó pero no está ahí): solo el nombre del evento (sin hora, sin textos debajo)
                    RootEventTitle(text: attributes.eventTitle)
                    crewLineView
                } else {
                    // Estado 1 (Antes de ir a la fiesta): hora tal cual está ahora y abajo el nombre
                    HStack(spacing: 6) {
                        Image(systemName: "clock")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundColor(limeAcid)
                        Text(attributes.startHourLabel)
                            .font(.system(size: 14, weight: .bold))
                            .foregroundColor(.white)
                    }

                    RootEventTitle(text: attributes.eventTitle)
                    crewLineView
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            // 3. Lado derecho
            HStack(spacing: 8) {
                if state.mode == "dancing" {
                    // Estado 3: pasos con la palabra "pasos" abajo y al lado un chevron hacia la derecha
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(formattedSteps)
                            .font(.system(size: 26, weight: .black, design: .default).italic())
                            .foregroundColor(limeAcid)
                            // El número rueda al cambiar, como un contador.
                            .contentTransition(.numericText())
                        Text("PASOS")
                            .font(.system(size: 11, weight: .black))
                            .foregroundColor(subtitleGray)
                    }

                    Image(systemName: "chevron.right")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundColor(limeAcid.opacity(0.85))
                } else if state.mode == "started_away" {
                    // Estado 2: solo "¡No te lo pierdas!" donde estaba la cuenta regresiva en rojo
                    Text("¡NO TE\nLO PIERDAS!")
                        .font(.system(size: 14, weight: .black))
                        .foregroundColor(liveRed)
                        .multilineTextAlignment(.trailing)
                        .lineLimit(2)
                        .fixedSize(horizontal: true, vertical: false)

                    Image(systemName: "chevron.right")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(liveRed.opacity(0.8))
                } else {
                    // Estado 1: cuenta regresiva bien ordenada
                    VStack(alignment: .trailing, spacing: 2) {
                        if startDate > Date() {
                            // Un Text con timerInterval se estira a todo el ancho disponible: como este lado
                            // tiene prioridad de espacio, se llevaba todo y dejaba el título en 0 de ancho.
                            // Se le pone un ancho máximo (alcanza para 4:59:59 en 18 pt).
                            Text(timerInterval: Date()...startDate, countsDown: true)
                                .font(.system(size: 18, weight: .black).monospacedDigit())
                                .foregroundColor(limeAcid)
                                .multilineTextAlignment(.trailing)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                                .frame(maxWidth: 96, alignment: .trailing)
                        } else {
                            Text("HOY")
                                .font(.system(size: 18, weight: .black))
                                .foregroundColor(limeAcid)
                        }

                        Text("COMIENZA EN")
                            .font(.system(size: 10, weight: .bold))
                            .foregroundColor(subtitleGray)
                    }

                    Image(systemName: "chevron.right")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(subtitleGray)
                }
            }
            .layoutPriority(1)
        }
        .padding(.horizontal, embedded ? 4 : 18)
        .padding(.vertical, embedded ? 6 : 16)
        .frame(maxWidth: .infinity)
        .background(embedded ? Color.clear : cardBg)
        .overlay(
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .stroke(embedded ? Color.clear : lineBorder, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}

/// Diseño de la Dynamic Island que se usó hasta dic 2026 (flyer a la izquierda, pasos a la derecha y la tarjeta
/// entera al expandir). Ya no se usa: la isla quedó vacía (ver `RootLiveActivityWidget`). Para volver, en
/// `dynamicIsland:` usar `expanded` en `DynamicIslandExpandedRegion(.bottom)` y `compactLeading`, `compactTrailing`
/// y `minimal`, y volver a poner `.keylineTint(RootLiveEventIslandViews.limeAcid)`.
@available(iOS 16.2, *)
enum RootLiveEventIslandViews {
    static let obsidianBg = Color(red: 11.0 / 255.0, green: 13.0 / 255.0, blue: 16.0 / 255.0)
    static let limeAcid = Color(red: 212.0 / 255.0, green: 1.0, blue: 0.0)
    static let liveRed = Color(red: 255.0 / 255.0, green: 90.0 / 255.0, blue: 54.0 / 255.0)

    static func expanded(_ context: ActivityViewContext<RootLiveEventAttributes>) -> some View {
        RootLiveEventLockScreenView(attributes: context.attributes, state: context.state, embedded: true)
    }

    static func compactLeading(_ context: ActivityViewContext<RootLiveEventAttributes>) -> some View {
        let thumb = decodeEventThumbnail(stateB64: context.state.thumbnailBase64, attrB64: context.attributes.thumbnailBase64)
        return ZStack {
            RoundedRectangle(cornerRadius: 7, style: .continuous)
                .fill(obsidianBg)
            if let uiImage = thumb {
                Image(uiImage: uiImage)
                    .resizable()
                    .scaledToFill()
            } else {
                Image(systemName: "sparkles")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundColor(limeAcid)
            }
        }
        .frame(width: 24, height: 24)
        .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
    }

    @ViewBuilder
    static func compactTrailing(_ context: ActivityViewContext<RootLiveEventAttributes>) -> some View {
        let startDate = Date(timeIntervalSince1970: context.state.eventStartEpochMs / 1000.0)
        if context.state.mode == "dancing" {
            Text("\(context.state.stepsCount)")
                .font(.system(size: 10, weight: .black).italic())
                .foregroundColor(limeAcid)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(maxWidth: 34, alignment: .trailing)
        } else if context.state.mode == "started_away" {
            Text("¡YA!")
                .font(.system(size: 10, weight: .black))
                .foregroundColor(liveRed)
                .lineLimit(1)
                .fixedSize()
        } else if startDate > Date() {
            Text(timerInterval: Date()...startDate, countsDown: true)
                .font(.system(size: 9, weight: .black).monospacedDigit())
                .foregroundColor(limeAcid)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(width: 38, alignment: .trailing)
        } else {
            Text(context.attributes.startHourLabel)
                .font(.system(size: 10, weight: .bold))
                .foregroundColor(.white)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .frame(maxWidth: 38, alignment: .trailing)
        }
    }

    @ViewBuilder
    static func minimal(_ context: ActivityViewContext<RootLiveEventAttributes>) -> some View {
        let thumb = decodeEventThumbnail(stateB64: context.state.thumbnailBase64, attrB64: context.attributes.thumbnailBase64)
        if let uiImage = thumb {
            Image(uiImage: uiImage)
                .resizable()
                .scaledToFill()
                .frame(width: 20, height: 20)
                .clipShape(Circle())
        } else if context.state.mode == "dancing" {
            Image(systemName: "flame.fill")
                .font(.system(size: 11, weight: .bold))
                .foregroundColor(limeAcid)
        } else if context.state.mode == "started_away" {
            Circle()
                .fill(liveRed)
                .frame(width: 8, height: 8)
        } else {
            Image(systemName: "sparkles")
                .font(.system(size: 10, weight: .bold))
                .foregroundColor(limeAcid)
        }
    }
}

/// Cara del isotipo de root (anteojos, cejas, boca y pera), en negro sobre el cuadrado lima. Sale de
/// `public/brand/root-mark.svg` (caja de 1024×1024); se dibuja con `eoFill` para que los huecos queden vacíos.
@available(iOS 16.2, *)
struct RootMarkFace: Shape {
    func path(in rect: CGRect) -> Path {
        let scale = min(rect.width, rect.height) / 1024.0
        let ox = rect.midX - 512.0 * scale
        let oy = rect.midY - 512.0 * scale
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: ox + x * scale, y: oy + y * scale) }
        var path = Path()
        path.move(to: p(504.4, 400.9))
        path.addCurve(to: p(478.4, 411.9), control1: p(496.8, 401.9), control2: p(485.6, 406.6))
        path.addCurve(to: p(474.6, 414.6), control1: p(476.7, 413.1), control2: p(475, 414.3))
        path.addCurve(to: p(469.9, 414.3), control1: p(474.1, 414.8), control2: p(472, 414.7))
        path.addCurve(to: p(427.9, 410.3), control1: p(462, 413.1), control2: p(438, 410.7))
        path.addCurve(to: p(410.7, 409.4), control1: p(424, 410.1), control2: p(416.4, 409.6))
        path.addCurve(to: p(335, 409.4), control1: p(397.4, 408.6), control2: p(347.3, 408.6))
        path.addCurve(to: p(315, 410.3), control1: p(329.7, 409.6), control2: p(320.7, 410.1))
        path.addCurve(to: p(207.7, 421.5), control1: p(286.1, 411.4), control2: p(248.3, 415.3))
        path.addCurve(to: p(174.6, 427.6), control1: p(200, 422.6), control2: p(184, 425.5))
        path.addCurve(to: p(165.8, 428.5), control1: p(169.2, 428.9), control2: p(167.2, 429))
        path.addLine(to: p(164, 427.9))
        path.addLine(to: p(164.2, 444.1))
        path.addLine(to: p(164.5, 460.3))
        path.addLine(to: p(167.1, 471.4))
        path.addCurve(to: p(170.3, 484.4), control1: p(168.6, 477.5), control2: p(170, 483.3))
        path.addCurve(to: p(173.1, 493.8), control1: p(170.7, 485.4), control2: p(171.9, 489.6))
        path.addCurve(to: p(281.6, 638.3), control1: p(192.6, 561.7), control2: p(234.2, 617.1))
        path.addCurve(to: p(377.8, 645.3), control1: p(310.9, 651.5), control2: p(343, 653.9))
        path.addCurve(to: p(435.5, 616.6), control1: p(400.9, 639.5), control2: p(416.5, 631.7))
        path.addCurve(to: p(454.4, 598.3), control1: p(442.5, 611.1), control2: p(446.2, 607.4))
        path.addCurve(to: p(489.2, 528.2), control1: p(468.9, 581.6), control2: p(483.4, 552.7))
        path.addCurve(to: p(494.6, 461.1), control1: p(494.4, 505.9), control2: p(494.9, 499.9))
        path.addLine(to: p(494.5, 428.3))
        path.addLine(to: p(498.3, 426.3))
        path.addCurve(to: p(524.2, 426.2), control1: p(507.4, 421.8), control2: p(515.1, 421.7))
        path.addLine(to: p(528, 428))
        path.addLine(to: p(528, 433.1))
        path.addCurve(to: p(530.1, 500.4), control1: p(528.3, 461.4), control2: p(529.3, 495))
        path.addCurve(to: p(577.6, 601), control1: p(536.8, 542.5), control2: p(552.3, 575.4))
        path.addCurve(to: p(663.7, 643.3), control1: p(601.2, 624.7), control2: p(628.2, 638))
        path.addCurve(to: p(706.3, 643.3), control1: p(670.9, 644.3), control2: p(698.6, 644.3))
        path.addCurve(to: p(754.2, 627), control1: p(722.1, 641.1), control2: p(738.4, 635.5))
        path.addCurve(to: p(817.9, 561.4), control1: p(776.4, 614.8), control2: p(803.3, 587.3))
        path.addCurve(to: p(821.5, 555.4), control1: p(818.6, 560.3), control2: p(820.2, 557.7))
        path.addCurve(to: p(833, 532.7), control1: p(824.5, 550.4), control2: p(830.9, 538.1))
        path.addCurve(to: p(836.1, 525.6), control1: p(834, 530.5), control2: p(835.3, 527.3))
        path.addCurve(to: p(851.7, 478.5), control1: p(840.6, 515.8), control2: p(848.7, 491.5))
        path.addCurve(to: p(854.9, 464.7), control1: p(852.7, 474.6), control2: p(854.2, 468.4))
        path.addCurve(to: p(858.6, 443.3), control1: p(855.8, 460.7), control2: p(857.9, 448.6))
        path.addCurve(to: p(859, 416.3), control1: p(859.3, 438.7), control2: p(859.5, 416.9))
        path.addCurve(to: p(856.5, 416.7), control1: p(858.8, 416.1), control2: p(857.7, 416.3))
        path.addCurve(to: p(844.1, 416.2), control1: p(853.8, 417.7), control2: p(852.5, 417.7))
        path.addCurve(to: p(782.2, 408.2), control1: p(828.3, 413.5), control2: p(799.7, 409.8))
        path.addCurve(to: p(769.6, 406.9), control1: p(778.6, 407.8), control2: p(772.9, 407.3))
        path.addCurve(to: p(736.5, 404.9), control1: p(766.1, 406.6), control2: p(751.3, 405.7))
        path.addCurve(to: p(629.2, 405.1), control1: p(708, 403.6), control2: p(653.1, 403.6))
        path.addCurve(to: p(553.6, 412.8), control1: p(599.2, 406.8), control2: p(572.1, 409.6))
        path.addLine(to: p(547.3, 414))
        path.addLine(to: p(544.3, 411.7))
        path.addCurve(to: p(504.4, 400.9), control1: p(532.6, 403.3), control2: p(517.2, 399.1))
        path.closeSubpath()
        path.move(to: p(684, 540))
        path.addCurve(to: p(674.5, 549.7), control1: p(682.6, 540.2), control2: p(680.5, 542.4))
        path.addCurve(to: p(661.5, 565.2), control1: p(670.1, 554.7), control2: p(664.4, 561.7))
        path.addCurve(to: p(636.7, 600.5), control1: p(635, 596.9), control2: p(635, 596.9))
        path.addCurve(to: p(643.7, 603.8), control1: p(637.8, 602.7), control2: p(641.3, 604.4))
        path.addCurve(to: p(674.3, 568.5), control1: p(645.7, 603.2), control2: p(647.9, 600.6))
        path.addCurve(to: p(685.6, 555), control1: p(677.3, 564.9), control2: p(682.4, 558.9))
        path.addCurve(to: p(690.6, 542.6), control1: p(691.9, 547.4), control2: p(692.4, 546.1))
        path.addCurve(to: p(685.7, 539.7), control1: p(689.9, 541.4), control2: p(686.1, 539))
        path.addCurve(to: p(684, 540), control1: p(685.7, 539.7), control2: p(684.8, 539.8))
        path.closeSubpath()
        path.move(to: p(313.6, 546.1))
        path.addCurve(to: p(304.5, 555.8), control1: p(312.9, 546.3), control2: p(309.1, 550.3))
        path.addCurve(to: p(293, 569.5), control1: p(300.2, 560.9), control2: p(295.1, 567))
        path.addCurve(to: p(266.5, 606.5), control1: p(266.1, 601.6), control2: p(265.2, 602.9))
        path.addCurve(to: p(273, 610.1), control1: p(267.4, 608.7), control2: p(270.7, 610.6))
        path.addCurve(to: p(291.7, 590), control1: p(275.8, 609.5), control2: p(276.3, 609))
        path.addCurve(to: p(298.1, 582.1), control1: p(294.1, 586.9), control2: p(297, 583.5))
        path.addCurve(to: p(306.6, 572), control1: p(299.2, 580.9), control2: p(303, 576.3))
        path.addCurve(to: p(317.2, 559), control1: p(310.2, 567.7), control2: p(315, 561.7))
        path.addCurve(to: p(321.4, 551.9), control1: p(320.7, 555), control2: p(321.4, 553.6))
        path.addCurve(to: p(313.6, 546.1), control1: p(321.4, 547.9), control2: p(317.8, 545.3))
        path.closeSubpath()
        path.move(to: p(721.3, 555.7))
        path.addCurve(to: p(714.9, 562.7), control1: p(720.1, 556.8), control2: p(717.3, 560))
        path.addCurve(to: p(701.7, 578.6), control1: p(712.7, 565.4), control2: p(706.8, 572.6))
        path.addCurve(to: p(675.9, 609.5), control1: p(691.2, 591.1), control2: p(679.5, 605))
        path.addCurve(to: p(677.7, 620.3), control1: p(672.1, 614.2), control2: p(672.9, 618.7))
        path.addCurve(to: p(685.7, 616.6), control1: p(680.5, 621.3), control2: p(682.9, 620.2))
        path.addCurve(to: p(707.3, 590.6), control1: p(686.7, 615.4), control2: p(696.4, 603.7))
        path.addCurve(to: p(729, 564.6), control1: p(718.1, 577.7), control2: p(727.9, 565.9))
        path.addCurve(to: p(726, 554), control1: p(732.6, 560.1), control2: p(731.1, 554.7))
        path.addCurve(to: p(721.3, 555.7), control1: p(724.1, 553.6), control2: p(723.4, 553.8))
        path.closeSubpath()
        path.move(to: p(353.1, 560.5))
        path.addCurve(to: p(335.2, 580.5), control1: p(351.8, 561), control2: p(345.5, 568.2))
        path.addCurve(to: p(322.4, 595.9), control1: p(332.3, 584.2), control2: p(326.5, 591.1))
        path.addCurve(to: p(312.6, 607.5), control1: p(318.2, 600.7), control2: p(313.9, 605.9))
        path.addCurve(to: p(309.4, 611.2), control1: p(311.3, 609.1), control2: p(309.9, 610.8))
        path.addCurve(to: p(305.2, 624.9), control1: p(303.4, 617.4), control2: p(302, 621.9))
        path.addCurve(to: p(337.1, 597), control1: p(310.1, 629.5), control2: p(310.1, 629.6))
        path.addCurve(to: p(360.9, 565.8), control1: p(360.4, 569), control2: p(360.9, 568.4))
        path.addCurve(to: p(353.1, 560.5), control1: p(360.9, 561.5), control2: p(357.1, 558.9))
        path.closeSubpath()
        path.move(to: p(179.3, 274.6))
        path.addCurve(to: p(172.4, 305.4), control1: p(166.5, 279.2), control2: p(162.6, 295.8))
        path.addCurve(to: p(198, 312.6), control1: p(176.7, 309.7), control2: p(179.3, 310.5))
        path.addCurve(to: p(217.5, 315), control1: p(206.7, 313.5), control2: p(213, 314.3))
        path.addCurve(to: p(230.7, 317.2), control1: p(219.5, 315.4), control2: p(225.4, 316.4))
        path.addCurve(to: p(278, 326.6), control1: p(250.7, 320.4), control2: p(255.5, 321.4))
        path.addCurve(to: p(290.3, 329.8), control1: p(282.3, 327.7), control2: p(287.9, 329.1))
        path.addCurve(to: p(304.8, 334.1), control1: p(292.7, 330.6), control2: p(299.2, 332.5))
        path.addCurve(to: p(402.5, 373.6), control1: p(333.6, 342.5), control2: p(380.9, 361.6))
        path.addCurve(to: p(427.5, 387.3), control1: p(406.2, 375.6), control2: p(421.7, 384.1))
        path.addCurve(to: p(444.5, 389.5), control1: p(434.2, 391), control2: p(439.1, 391.6))
        path.addCurve(to: p(456.1, 366.5), control1: p(453.9, 386.1), control2: p(459.1, 375.8))
        path.addCurve(to: p(438.6, 350.7), control1: p(454.3, 360.7), control2: p(450.6, 357.3))
        path.addCurve(to: p(396.7, 329.2), control1: p(427.3, 344.4), control2: p(401, 330.9))
        path.addCurve(to: p(387.4, 325), control1: p(395.2, 328.6), control2: p(391, 326.7))
        path.addCurve(to: p(375.1, 319.7), control1: p(383.8, 323.4), control2: p(378.3, 320.9))
        path.addCurve(to: p(365.8, 315.9), control1: p(371.9, 318.3), control2: p(367.7, 316.7))
        path.addCurve(to: p(360, 313.5), control1: p(364, 315.1), control2: p(361.4, 314))
        path.addCurve(to: p(353.2, 311.1), control1: p(358.5, 313), control2: p(355.6, 311.9))
        path.addCurve(to: p(330.4, 303.1), control1: p(348.8, 309.3), control2: p(338.1, 305.6))
        path.addCurve(to: p(311.3, 297.1), control1: p(326.7, 301.8), control2: p(322.6, 300.6))
        path.addCurve(to: p(306.6, 295.6), control1: p(310.2, 296.8), control2: p(308.1, 296.1))
        path.addCurve(to: p(271.8, 287), control1: p(304, 294.8), control2: p(285.3, 290.1))
        path.addCurve(to: p(258.5, 284.2), control1: p(268.4, 286.2), control2: p(262.4, 284.9))
        path.addCurve(to: p(248.6, 282.3), control1: p(254.5, 283.4), control2: p(250.1, 282.6))
        path.addCurve(to: p(203.6, 275.5), control1: p(241.1, 280.7), control2: p(215.3, 276.8))
        path.addCurve(to: p(179.3, 274.6), control1: p(185.5, 273.4), control2: p(182.7, 273.3))
        path.closeSubpath()
        path.move(to: p(823.2, 273.7))
        path.addCurve(to: p(815.5, 274.9), control1: p(821.5, 274.1), control2: p(818.1, 274.6))
        path.addCurve(to: p(785, 280), control1: p(810.9, 275.5), control2: p(792.2, 278.6))
        path.addCurve(to: p(716.8, 297.1), control1: p(769.8, 282.6), control2: p(732.4, 292.1))
        path.addCurve(to: p(703, 301.7), control1: p(713.9, 298.1), control2: p(707.7, 300.1))
        path.addCurve(to: p(689.4, 306.3), control1: p(698.2, 303.2), control2: p(692.1, 305.3))
        path.addCurve(to: p(669.9, 313.7), control1: p(676.4, 311.1), control2: p(674.2, 311.9))
        path.addCurve(to: p(649.7, 322.2), control1: p(664.2, 315.9), control2: p(654.1, 320.2))
        path.addCurve(to: p(646.2, 323.7), control1: p(647.9, 323), control2: p(646.3, 323.7))
        path.addCurve(to: p(611.9, 340.7), control1: p(645.7, 323.7), control2: p(617, 337.8))
        path.addCurve(to: p(601.4, 346.4), control1: p(609.1, 342.2), control2: p(604.3, 344.7))
        path.addCurve(to: p(579.8, 358.8), control1: p(597.1, 348.7), control2: p(590.8, 352.3))
        path.addCurve(to: p(564.3, 373), control1: p(568.1, 365.7), control2: p(566.5, 367.2))
        path.addCurve(to: p(573.2, 395.9), control1: p(561.2, 381.5), control2: p(565.3, 392.1))
        path.addCurve(to: p(576.9, 397.7), control1: p(574.3, 396.4), control2: p(576, 397.2))
        path.addCurve(to: p(590.2, 395.8), control1: p(579.5, 398.9), control2: p(585.9, 398))
        path.addCurve(to: p(603, 388.5), control1: p(592.2, 394.8), control2: p(598, 391.5))
        path.addCurve(to: p(689.6, 346.1), control1: p(629.7, 372.5), control2: p(667.3, 354.1))
        path.addCurve(to: p(703.7, 341), control1: p(691.9, 345.4), control2: p(698.2, 343))
        path.addCurve(to: p(777.1, 320), control1: p(725.2, 333), control2: p(749.5, 326.1))
        path.addCurve(to: p(824.6, 311.3), control1: p(795.2, 316), control2: p(805.8, 314))
        path.addCurve(to: p(833.6, 310), control1: p(826.8, 311.1), control2: p(830.9, 310.5))
        path.addCurve(to: p(840, 274.8), control1: p(852.5, 307.1), control2: p(856.7, 283.6))
        path.addCurve(to: p(823.2, 273.7), control1: p(837.1, 273.3), control2: p(828.7, 272.7))
        path.closeSubpath()
        path.move(to: p(600.6, 680.2))
        path.addCurve(to: p(590.6, 687.6), control1: p(596.4, 680.9), control2: p(593.3, 683.1))
        path.addCurve(to: p(559.6, 716.1), control1: p(579.7, 704.8), control2: p(571, 712.9))
        path.addCurve(to: p(537.7, 716.7), control1: p(554.1, 717.5), control2: p(542.6, 717.9))
        path.addCurve(to: p(459.8, 720.1), control1: p(515.9, 711.6), control2: p(481.7, 713.1))
        path.addCurve(to: p(413.3, 749.1), control1: p(442.1, 725.9), control2: p(424.5, 736.8))
        path.addCurve(to: p(407.5, 762), control1: p(408.7, 754.1), control2: p(407.6, 756.7))
        path.addCurve(to: p(421.1, 776.1), control1: p(407.4, 769.8), control2: p(412.7, 775.4))
        path.addCurve(to: p(436.6, 768.4), control1: p(426.3, 776.6), control2: p(429.8, 774.9))
        path.addCurve(to: p(530.3, 745.9), control1: p(458.3, 747.4), control2: p(489.3, 739.9))
        path.addCurve(to: p(557, 747.2), control1: p(540.4, 747.4), control2: p(552.3, 748))
        path.addCurve(to: p(612.8, 707.9), control1: p(580.7, 743.3), control2: p(598, 731.2))
        path.addCurve(to: p(618.1, 694.2), control1: p(617, 701.5), control2: p(618.1, 698.5))
        path.addCurve(to: p(600.6, 680.2), control1: p(618.1, 684.9), control2: p(610.3, 678.7))
        path.closeSubpath()
        path.move(to: p(507.8, 772.1))
        path.addCurve(to: p(464.9, 775), control1: p(493.4, 778.9), control2: p(479.6, 779.8))
        path.addCurve(to: p(456.7, 774.3), control1: p(459.4, 773.3), control2: p(459.2, 773.3))
        path.addCurve(to: p(456.7, 787.9), control1: p(450.3, 776.6), control2: p(450.3, 785.3))
        path.addCurve(to: p(502.7, 790.2), control1: p(472.9, 794.4), control2: p(487.7, 795.1))
        path.addCurve(to: p(518.7, 783), control1: p(509.3, 788), control2: p(517.1, 784.5))
        path.addCurve(to: p(517.9, 771.7), control1: p(522, 779.8), control2: p(521.6, 774.7))
        path.addCurve(to: p(507.8, 772.1), control1: p(515.2, 769.7), control2: p(512.6, 769.8))
        path.closeSubpath()
        return path
    }
}

/// Isotipo de root para la Dynamic Island: la cara en negro sobre lima, en un cuadrado redondeado (al lado de la
/// cámara) o en un círculo (cuando la isla la ocupa otra app). Quieto: la Live Activity no corre animaciones propias.
@available(iOS 16.2, *)
struct RootIslandMark: View {
    var size: CGFloat
    var circle: Bool = false

    private let limeAcid = Color(red: 212.0 / 255.0, green: 1.0, blue: 0.0)
    private let ink = Color(red: 10.0 / 255.0, green: 11.0 / 255.0, blue: 13.0 / 255.0) // #0A0B0D

    var body: some View {
        ZStack {
            if circle {
                Circle().fill(limeAcid)
            } else {
                RoundedRectangle(cornerRadius: size * 0.2685, style: .continuous).fill(limeAcid)
            }
            RootMarkFace()
                .fill(ink, style: FillStyle(eoFill: true))
                // En el círculo la cara va un poco más chica para no tocar el borde.
                .padding(circle ? size * 0.08 : 0)
        }
        .frame(width: size, height: size)
        .accessibilityLabel("root")
    }
}

/// En la extensión la acción del flyer no hace nada: iOS corre `RootRefreshStepsIntent` en la app, donde está el
/// `RootLiveStepsRefresher` de verdad (`SceneDelegate.swift`). Este existe solo para que el archivo compartido compile.
@available(iOS 17.0, *)
enum RootLiveStepsRefresher {
    static func refresh(eventId: String) async {}
}

@available(iOS 16.2, *)
@main
struct RootLiveActivityBundle: WidgetBundle {
    var body: some Widget {
        RootLiveActivityWidget()
    }
}

@available(iOS 16.2, *)
struct RootLiveActivityWidget: Widget {
    private let cardBg = Color(red: 20.0 / 255.0, green: 20.0 / 255.0, blue: 22.0 / 255.0)
    private let limeAcid = Color(red: 212.0 / 255.0, green: 1.0, blue: 0.0)
    private let subtitleGray = Color(red: 142.0 / 255.0, green: 142.0 / 255.0, blue: 147.0 / 255.0)

    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RootLiveEventAttributes.self) { context in
            RootLiveEventLockScreenView(
                attributes: context.attributes,
                state: context.state,
                isStale: context.isStale
            )
            .widgetURL(Self.tapURL(context))
            .activityBackgroundTint(cardBg)
            .activitySystemActionForegroundColor(limeAcid)
        } dynamicIsland: { context in
            // Dynamic Island mínima (dic 2026): el banner de pasos se ve en la pantalla de bloqueo y en la isla va solo
            // el isotipo de root, quieto. ActivityKit no deja una Live Activity sin isla ni elegir el círculo de
            // afuera (`minimal`): iOS lo usa cuando hay dos o más Live Activities y decide cuál va en cada lugar.
            // Sola, va al lado de la cámara (`compactLeading`, a la derecha nada). Mantenerla apretada no la expande
            // con contenido. El diseño anterior (flyer a la izquierda, pasos a la derecha, la tarjeta entera al
            // expandir) está en `RootLiveEventIslandViews`, sin usar, por si se quiere volver.
            DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    EmptyView()
                }
            } compactLeading: {
                RootIslandMark(size: 22)
            } compactTrailing: {
                EmptyView()
            } minimal: {
                RootIslandMark(size: 22, circle: true)
            }
            .widgetURL(Self.tapURL(context))
        }
    }

    /// Mientras alguien de la crew te busca, el toque abre Localizar hacia esa persona; si no, el evento.
    private static func tapURL(_ context: ActivityViewContext<RootLiveEventAttributes>) -> URL? {
        if let link = context.state.crewLink, context.state.crewLine?.isEmpty == false, let url = URL(string: link) {
            return url
        }
        return URL(string: "root://events/\(context.attributes.eventId)")
    }
}
