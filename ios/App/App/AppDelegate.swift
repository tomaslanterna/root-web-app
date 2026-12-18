import UIKit
import Capacitor
import ObjectiveC.runtime

extension UIImagePickerController {
    private static let swizzleCameraAvailability: Void = {
        guard let originalMethod = class_getClassMethod(UIImagePickerController.self, #selector(isSourceTypeAvailable(_:))),
              let swizzledMethod = class_getClassMethod(UIImagePickerController.self, #selector(root_isSourceTypeAvailable(_:))) else {
            return
        }
        method_exchangeImplementations(originalMethod, swizzledMethod)
    }()

    static func disableCameraInFileInputs() {
        _ = swizzleCameraAvailability
    }

    @objc private class func root_isSourceTypeAvailable(_ sourceType: UIImagePickerController.SourceType) -> Bool {
        if sourceType == .camera {
            return false
        }
        return root_isSourceTypeAvailable(sourceType)
    }
}

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // Override point for customization after application launch.
        UIImagePickerController.disableCameraInFileInputs()
        return true
    }

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }

    /// "X te está buscando" (`crew.finder_ping`) llega con `content-available`: iOS despierta la app unos segundos en
    /// segundo plano (si no se cerró a mano) y el nativo recibe el token UWB de quien busca (`RootFinderBackground`).
    func application(_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any],
                     fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void) {
        guard (userInfo["type"] as? String) == "crew.finder_ping" else {
            completionHandler(.noData)
            return
        }
        RootFinderBackground.shared.wake { completionHandler(.newData) }
    }

    /// iOS despierta la app cuando termina la subida en segundo plano de una llegada guardada sin conexión.
    func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
                     completionHandler: @escaping () -> Void) {
        guard identifier == RootNativeLiveStatus.backgroundSessionId else {
            completionHandler()
            return
        }
        RootNativeLiveStatus.shared.backgroundCompletionHandler = completionHandler
        RootNativeLiveStatus.shared.resumeBackgroundSession()
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
